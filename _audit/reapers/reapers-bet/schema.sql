-- Run once in the Supabase SQL editor, then run seed.sql.
create table players (id serial primary key, name text unique not null, club text);
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null, display_name text not null,
  coins int not null default 0 check (coins >= 0),
  is_admin boolean not null default false,
  suspended boolean not null default false,
  player_id int unique references players);
create table matches (
  id serial primary key, a int not null references players, b int not null references players,
  play_by date not null,
  status text not null default 'open' check (status in ('open','locked','settled','void')),
  score_a int check (score_a >= 0), score_b int check (score_b >= 0),
  odds_a numeric(8,2), odds_d numeric(8,2) default 5.00, odds_b numeric(8,2),
  odds_override boolean not null default false, check (a <> b));
create table bets (
  id bigserial primary key, user_id uuid not null references profiles on delete cascade,
  match_id int not null references matches, pick text not null check (pick in ('a','d','b')),
  stake int not null check (stake >= 10), odds numeric(8,2) not null,
  status text not null default 'pending' check (status in ('pending','won','lost','void','cancelled')),
  created_at timestamptz not null default now());
create unique index one_pending on bets (user_id, match_id) where status = 'pending';
create table ledger (
  id bigserial primary key, user_id uuid not null references profiles on delete cascade,
  amount int not null, reason text not null, match_id int references matches,
  created_at timestamptz not null default now());

create function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;

-- Every coin change goes through here
create function move_coins(u uuid, amt int, why text, m int default null) returns void
language sql security definer set search_path = public as $$
  update profiles set coins = coins + amt where id = u;
  insert into ledger (user_id, amount, reason, match_id) values (u, amt, why, m);
$$;

create function new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare un text := lower(split_part(new.email,'@',1)); dn text := new.raw_user_meta_data->>'username';
begin
  if new.email not like '%@example.com' or un !~ '^[a-z0-9_]{3,20}$' then raise exception 'Invalid username'; end if;
  insert into profiles (id, username, display_name)
  values (new.id, un, case when lower(dn) = un then dn else un end);
  perform move_coins(new.id, 1000, 'welcome');
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();

create function strength(p int) returns int language sql stable set search_path = public as $$
  select coalesce((select case when score_a = score_b then 2
      when (a = p) = (score_a > score_b) then 3 else 1 end
    from matches where status = 'settled' and p in (a,b) order by id desc limit 1), 2) $$;

create function recalc() returns void language sql security definer set search_path = public as $$
  update matches set
    odds_a = round((strength(a) + strength(b)) / (0.8 * strength(a)), 2),
    odds_b = round((strength(a) + strength(b)) / (0.8 * strength(b)), 2)
  where status in ('open','locked') and not odds_override;
$$;

create function is_open(m matches) returns boolean language sql stable set search_path = public as $$
  select m.status = 'open'
    and (now() at time zone 'Africa/Lagos') < m.play_by + time '23:59'
    and not exists (select 1 from matches e where e.id < m.id and e.status in ('open','locked')
      and (e.a in (m.a, m.b) or e.b in (m.a, m.b))) $$;

create function open_matches() returns setof int language sql stable security definer set search_path = public as
$$ select id from matches m where is_open(m) $$;

create function place_bet(p_match int, p_pick text, p_stake int) returns void
language plpgsql security definer set search_path = public as $$
declare me profiles; m matches;
begin
  select * into me from profiles where id = auth.uid() for update;
  if me.id is null or me.suspended then raise exception 'You cannot place bets'; end if;
  if p_stake is null or p_stake < 10 then raise exception 'Minimum stake is 10'; end if;
  if p_stake > me.coins then raise exception 'Not enough coins'; end if;
  select * into m from matches where id = p_match for share;
  if m.id is null or not is_open(m) then raise exception 'Betting is closed for this match'; end if;
  if me.player_id in (m.a, m.b) then raise exception 'You cannot bet on your own match'; end if;
  if exists (select 1 from bets where user_id = me.id and match_id = m.id and status = 'pending')
    then raise exception 'You already have a bet on this match'; end if;
  insert into bets (user_id, match_id, pick, stake, odds) values (me.id, m.id, p_pick, p_stake,
    case p_pick when 'a' then m.odds_a when 'b' then m.odds_b else m.odds_d end);
  perform move_coins(me.id, -p_stake, 'stake', m.id);
end $$;

create function cancel_bet(p_bet bigint) returns void language plpgsql security definer set search_path = public as $$
declare t bets; m matches;
begin
  select * into t from bets where id = p_bet and user_id = auth.uid() and status = 'pending';
  if t.id is null then raise exception 'No pending bet found'; end if;
  select * into m from matches where id = t.match_id for share;
  if not is_open(m) then raise exception 'This match is locked'; end if;
  update bets set status = 'cancelled' where id = t.id and status = 'pending';
  if found then perform move_coins(t.user_id, t.stake, 'refund', m.id); end if;
end $$;

create function lock_match(p_match int, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update matches set status = case when p_locked then 'locked' else 'open' end
  where id = p_match and status in ('open','locked');
end $$;

-- Settle, correct (call again with a new score) or void (both scores null)
create function resolve_match(p_match int, p_a int, p_b int) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; r record; res text;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if (p_a is null) <> (p_b is null) then raise exception 'Enter both scores'; end if;
  select * into m from matches where id = p_match for update;
  if m.id is null then raise exception 'No such match'; end if;
  if (m.status = 'settled' and m.score_a = p_a and m.score_b = p_b) or (m.status = 'void' and p_a is null)
    then return; end if;
  -- take back earlier payouts, refunds and player bonuses, never below zero
  for r in select user_id, sum(amount)::int net from ledger
    where match_id = m.id and reason in ('payout','refund','player','reversal')
      and user_id in (select user_id from bets where match_id = m.id and status <> 'cancelled'
                      union select id from profiles where player_id in (m.a, m.b))
    group by user_id
  loop
    -- refunds from self-cancelled bets stay with the user
    r.net := r.net - coalesce((select sum(stake) from bets where user_id = r.user_id
      and match_id = m.id and status = 'cancelled'), 0);
    if r.net > 0 then
      perform move_coins(r.user_id, -least(r.net, (select coins from profiles where id = r.user_id)), 'reversal', m.id);
    end if;
  end loop;
  update bets set status = 'pending' where match_id = m.id and status <> 'cancelled';
  update matches set score_a = p_a, score_b = p_b,
    status = case when p_a is null then 'void' else 'settled' end where id = m.id;
  res := case when p_a > p_b then 'a' when p_a < p_b then 'b' else 'd' end;
  for r in select * from bets where match_id = m.id and status = 'pending' loop
    if p_a is null then
      update bets set status = 'void' where id = r.id;
      perform move_coins(r.user_id, r.stake, 'refund', m.id);
    elsif r.pick = res then
      update bets set status = 'won' where id = r.id;
      perform move_coins(r.user_id, floor(r.stake * r.odds)::int, 'payout', m.id);
    else
      update bets set status = 'lost' where id = r.id;
    end if;
  end loop;
  if p_a is not null then
    for r in select id, player_id from profiles where player_id in (m.a, m.b) loop
      perform move_coins(r.id, case when res = 'd' then 100
        when (res = 'a') = (r.player_id = m.a) then 150 else 50 end, 'player', m.id);
    end loop;
  end if;
  perform recalc();
end $$;

-- Security: read-only tables for users; writes only through functions
alter table players enable row level security;
alter table matches enable row level security;
alter table profiles enable row level security;
alter table bets enable row level security;
alter table ledger enable row level security;
create policy read on players for select to authenticated using (true);
create policy read on matches for select to authenticated using (true);
create policy read on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy read on bets for select to authenticated using (user_id = auth.uid() or is_admin());
create policy read on ledger for select to authenticated using (user_id = auth.uid() or is_admin());
revoke insert, update, delete, truncate on players, matches, profiles, bets, ledger from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_admin(), open_matches(), place_bet(int,text,int), cancel_bet(bigint),
  lock_match(int,boolean), resolve_match(int,int,int) to authenticated;

alter publication supabase_realtime add table matches, bets, profiles;
