-- Run after 001. Keeps all data; safe to run again.
begin;
create table if not exists settings (key text primary key, value numeric not null);
insert into settings values ('draw_chance',0.2),('min_stake',10),('max_stake',100000),
  ('player_win',150),('player_draw',100),('player_loss',50) on conflict do nothing;
create table if not exists admin_log (id bigserial primary key, admin_id uuid references profiles on delete set null,
  details text not null, created_at timestamptz not null default now());
alter table settings enable row level security;
alter table admin_log enable row level security;
drop policy if exists read on settings;
drop policy if exists read on admin_log;
create policy read on settings for select to authenticated using (true);
create policy read on admin_log for select to authenticated using (is_admin());
revoke insert, update, delete, truncate on settings, admin_log from anon, authenticated;
grant select on settings, admin_log to authenticated;
alter table bets drop constraint if exists bets_stake_check;
alter table bets add constraint bets_stake_check check (stake > 0);

create or replace function cfg(k text) returns numeric language sql stable security definer set search_path = public as
$$ select value from settings where key = k $$;
create or replace function need_admin(what text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  insert into admin_log (admin_id, details) values (auth.uid(), what);
end $$;

create or replace function recalc() returns void language sql security definer set search_path = public as $$
  update matches set
    odds_a = round((strength(a) + strength(b)) / ((1 - cfg('draw_chance')) * strength(a)), 2),
    odds_b = round((strength(a) + strength(b)) / ((1 - cfg('draw_chance')) * strength(b)), 2),
    odds_d = round(1 / cfg('draw_chance'), 2)
  where status in ('open','locked') and not odds_override;
$$;

create or replace function log_match() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_admin() and (old.status, old.score_a, old.score_b) is distinct from (new.status, new.score_a, new.score_b) then
    insert into admin_log (admin_id, details) values (auth.uid(),
      concat('Match ', new.id, ': ', new.status, ' ', new.score_a, '-', new.score_b));
  end if;
  return new;
end $$;
drop trigger if exists match_log on matches;
create trigger match_log after update on matches for each row execute function log_match();

create or replace function admin_coins(u uuid, amt int, why text) returns void
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  if coalesce(amt,0) = 0 or coalesce(trim(why),'') = '' then raise exception 'Enter an amount and a reason'; end if;
  select * into p from profiles where id = u for update;
  if p.coins + amt < 0 then raise exception 'Balance cannot go below zero'; end if;
  perform need_admin(concat(amt, ' coins for ', p.username, ': ', why));
  perform move_coins(u, amt, 'admin: ' || why);
end $$;

create or replace function admin_user(u uuid, p_suspended boolean, p_player int) returns void
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  perform need_admin(concat('User ', (select username from profiles where id = u), ': suspended=', p_suspended,
    ', player=', (select name from players where id = p_player)));
  update profiles set suspended = p_suspended, player_id = p_player where id = u;
  -- refund pending bets on the newly linked player's own matches
  for t in update bets set status = 'cancelled' from matches m
    where m.id = bets.match_id and bets.user_id = u and bets.status = 'pending' and p_player in (m.a, m.b)
    returning bets.stake, bets.match_id
  loop perform move_coins(u, t.stake, 'refund', t.match_id); end loop;
end $$;

create or replace function admin_player(p_id int, p_name text, p_club text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_name),'') = '' then raise exception 'Name is required'; end if;
  perform need_admin('Saved player ' || p_name);
  if p_id is null then insert into players (name, club) values (trim(p_name), nullif(trim(p_club),''));
  else update players set name = trim(p_name), club = nullif(trim(p_club),'') where id = p_id; end if;
end $$;

create or replace function admin_fixture(p_id int, p_a text, p_b text, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare x int; y int; m matches;
begin
  select id into x from players where lower(name) = lower(trim(p_a));
  select id into y from players where lower(name) = lower(trim(p_b));
  if x is null or y is null then raise exception 'Unknown player: % v %', p_a, p_b; end if;
  perform need_admin(concat('Saved fixture ', p_a, ' v ', p_b, ' ', p_date));
  if p_id is null then insert into matches (a, b, play_by) values (x, y, p_date);
  else
    select * into m from matches where id = p_id for update;
    if m.status not in ('open','locked') then raise exception 'Finished matches cannot be edited'; end if;
    if (m.a, m.b) <> (x, y) and exists (select 1 from bets where match_id = p_id)
      then raise exception 'This match has bets, so only the date can change'; end if;
    update matches set a = x, b = y, play_by = p_date where id = p_id;
  end if;
  perform recalc();
end $$;

create or replace function admin_delete(kind text, p_id int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_admin(concat('Deleted ', kind, ' ', p_id));
  if kind = 'match' then
    if exists (select 1 from bets where match_id = p_id) or exists (select 1 from ledger where match_id = p_id)
      then raise exception 'This match has bets or payments'; end if;
    delete from matches where id = p_id;
  else
    if exists (select 1 from matches where p_id in (a,b)) or exists (select 1 from profiles where player_id = p_id)
      then raise exception 'Remove this player''s fixtures and account link first'; end if;
    delete from players where id = p_id;
  end if;
end $$;

create or replace function admin_odds(p_id int, x numeric, d numeric, y numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if x is not null and (d is null or y is null or least(x,d,y) <= 1) then raise exception 'All odds must be above 1'; end if;
  perform need_admin(concat('Match ', p_id, ' odds: ', coalesce(concat_ws(' / ', x, d, y), ''), case when x is null then 'automatic' end));
  update matches set odds_override = x is not null, odds_a = coalesce(x, odds_a), odds_d = coalesce(d, odds_d),
    odds_b = coalesce(y, odds_b) where id = p_id and status in ('open','locked');
  perform recalc();
end $$;

create or replace function admin_setting(k text, v numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if v is null or (k = 'draw_chance' and v not between 0.05 and 0.6) or (k <> 'draw_chance' and (v < 0 or v <> floor(v)))
    or (k = 'min_stake' and (v < 1 or v > cfg('max_stake'))) or (k = 'max_stake' and v < cfg('min_stake'))
    then raise exception 'That value is not allowed'; end if;
  perform need_admin(concat('Setting ', k, ' = ', v));
  update settings set value = v where key = k;
  perform recalc();
end $$;

create or replace function resolve_match(p_match int, p_a int, p_b int) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; r record; res text; bal int;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if (p_a is null) <> (p_b is null) then raise exception 'Enter both scores'; end if;
  select * into m from matches where id = p_match for update;
  if m.id is null then raise exception 'No such match'; end if;
  if (m.status = 'settled' and m.score_a = p_a and m.score_b = p_b) or (m.status = 'void' and p_a is null)
    then return; end if;
  res := case when p_a > p_b then 'a' when p_a < p_b then 'b' else 'd' end;
  update matches set score_a = p_a, score_b = p_b,
    status = case when p_a is null then 'void' else 'settled' end where id = m.id;
  update bets set status = case when p_a is null then 'void' when pick = res then 'won' else 'lost' end
  where match_id = m.id and status <> 'cancelled';

  for r in
    with kept as (  -- coins from this match the user still has on record, shortfalls included
      select user_id, sum(amount) amt from ledger
      where match_id = m.id and reason in ('payout','refund','player','reversal') group by user_id
      union all  -- self-cancel refunds are not settlement money
      select user_id, -sum(stake) from bets where match_id = m.id and status = 'cancelled' group by user_id
    ), owed as (
      select user_id, case status when 'void' then stake else floor(stake * odds) end amt
      from bets where match_id = m.id and status in ('won','void')
      union all
      select id, case when res = 'd' then cfg('player_draw') when (res = 'a') = (player_id = m.a) then cfg('player_win') else cfg('player_loss') end
      from profiles where p_a is not null and player_id in (m.a, m.b)
    )
    select user_id, sum(amt)::int delta from
      (select user_id, amt from owed union all select user_id, -amt from kept) x
    group by user_id order by user_id
  loop
    select coins into bal from profiles where id = r.user_id for update;
    r.delta := greatest(r.delta, -bal);  -- never below zero
    if r.delta <> 0 then
      perform move_coins(r.user_id, r.delta,
        case when r.delta < 0 then 'reversal' when p_a is null then 'refund' else 'payout' end, m.id);
    end if;
  end loop;
  perform recalc();
end $$;

create or replace function place_bet(p_match int, p_pick text, p_stake int) returns void
language plpgsql security definer set search_path = public as $$
declare me profiles; m matches;
begin
  select * into me from profiles where id = auth.uid() for update;
  if me.id is null or me.suspended then raise exception 'You cannot place bets'; end if;
  if p_stake is null or p_stake < cfg('min_stake') or p_stake > cfg('max_stake')
    then raise exception 'Stake must be % to %', cfg('min_stake'), cfg('max_stake'); end if;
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

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_admin(), open_matches(), place_bet(int,text,int), cancel_bet(bigint),
  lock_match(int,boolean), resolve_match(int,int,int), admin_coins(uuid,int,text), admin_user(uuid,boolean,int),
  admin_player(int,text,text), admin_fixture(int,text,text,date), admin_delete(text,int),
  admin_odds(int,numeric,numeric,numeric), admin_setting(text,numeric) to authenticated;
commit;
