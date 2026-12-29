-- Run after 004. Keeps all users, bets and balances; safe to run again.
begin;
insert into settings values ('odds_over',1.80),('odds_under',1.90),('odds_btts_yes',1.70),('odds_btts_no',2.00),
  ('odds_score',8.00),('odds_champion',8.00),('champion_open',0),('champion',0) on conflict do nothing;
alter table bets add column if not exists market text not null default 'winner';
alter table bets drop constraint if exists bets_pick_check;
alter table bets alter column match_id drop not null;
alter table bets alter column odds type numeric;
-- "paid" = settlement coins each bet currently holds, taken from the ledger for old bets
alter table bets add column if not exists paid int;
update bets b set paid = coalesce((select sum(amount) from ledger l where l.user_id = b.user_id and l.match_id = b.match_id
    and reason in ('payout','refund','reversal')), 0)
  - coalesce((select sum(stake) from bets c where c.user_id = b.user_id and c.match_id = b.match_id and c.status = 'cancelled'), 0)
where paid is null and status <> 'cancelled';
update bets set paid = 0 where paid is null;
alter table bets alter column paid set default 0, alter column paid set not null;
-- match rewards are now tracked under "player" only
update ledger l set reason = 'player' where reason = 'reversal' and match_id is not null
  and not exists (select 1 from bets b where b.user_id = l.user_id and b.match_id = l.match_id and b.status <> 'cancelled');

create table if not exists acca_legs (bet_id bigint references bets on delete cascade, match_id int references matches,
  market text not null, pick text not null, odds numeric not null, primary key (bet_id, match_id));
alter table acca_legs enable row level security;
drop policy if exists read on acca_legs;
create policy read on acca_legs for select to authenticated
  using (exists (select 1 from bets b where b.id = bet_id and (b.user_id = auth.uid() or is_admin())));
revoke insert, update, delete, truncate on acca_legs from anon, authenticated;
grant select on acca_legs to authenticated;
drop index if exists one_pending;
create unique index if not exists one_pending_market on bets (user_id, match_id, market) where status = 'pending';
create unique index if not exists one_pending_champion on bets (user_id) where status = 'pending' and market = 'champion';

create or replace function champion_is_open() returns boolean language sql stable security definer set search_path = public as $$
  select cfg('champion') = 0 and (cfg('champion_open') = 1 or not exists (select 1 from matches
    where status <> 'open' or (now() at time zone 'Africa/Lagos') >= play_by + time '23:59')) $$;

create or replace function place(p_legs jsonb, p_stake int) returns void
language plpgsql security definer set search_path = public as $$
declare me profiles; m matches; l record; n int := jsonb_array_length(p_legs); o numeric; total numeric := 1; bid bigint;
begin
  select * into me from profiles where id = auth.uid() for update;
  if me.id is null or me.suspended then raise exception 'You cannot place bets'; end if;
  if p_stake is null or p_stake < cfg('min_stake') or p_stake > cfg('max_stake')
    then raise exception 'Stake must be % to %', cfg('min_stake'), cfg('max_stake'); end if;
  if p_stake > me.coins then raise exception 'Not enough coins'; end if;
  if n not between 1 and 5 then raise exception 'Pick 1 to 5 selections'; end if;
  if n <> (select count(distinct x->>'m') from jsonb_array_elements(p_legs) x) and n > 1
    then raise exception 'One pick per match'; end if;

  if p_legs->0->>'market' = 'champion' then
    if n > 1 or not champion_is_open() then raise exception 'Tournament winner betting is closed'; end if;
    if me.player_id is not null then raise exception 'Players cannot bet on the tournament winner'; end if;
    if not exists (select 1 from players where id::text = p_legs->0->>'pick') then raise exception 'Unknown player'; end if;
    insert into bets (user_id, market, pick, stake, odds) values (me.id, 'champion', p_legs->0->>'pick', p_stake, cfg('odds_champion'));
    perform move_coins(me.id, -p_stake, 'stake');
    return;
  end if;

  insert into bets (user_id, market, pick, stake, odds, match_id) values (me.id,
    case when n = 1 then p_legs->0->>'market' else 'acca' end, case when n = 1 then p_legs->0->>'pick' else 'acca' end,
    p_stake, 1, case when n = 1 then (p_legs->0->>'m')::int end) returning id into bid;
  for l in select * from jsonb_to_recordset(p_legs) as x(m int, market text, pick text) loop
    select * into m from matches where id = l.m for share;
    if m.id is null or not is_open(m) then raise exception 'Betting is closed for a match you picked'; end if;
    if me.player_id in (m.a, m.b) then raise exception 'You cannot bet on your own match'; end if;
    o := case l.market || ':' || l.pick
      when 'winner:a' then m.odds_a when 'winner:d' then m.odds_d when 'winner:b' then m.odds_b
      when 'goals:over' then cfg('odds_over') when 'goals:under' then cfg('odds_under')
      when 'btts:yes' then cfg('odds_btts_yes') when 'btts:no' then cfg('odds_btts_no')
      else case when l.market = 'score' and l.pick ~ '^(0|[1-9][0-9]?)-(0|[1-9][0-9]?)$' then cfg('odds_score') end end;
    if o is null then raise exception 'Invalid selection'; end if;
    total := total * o;
    if n > 1 then insert into acca_legs values (bid, m.id, l.market, l.pick, o); end if;
  end loop;
  update bets set odds = total where id = bid;
  perform move_coins(me.id, -p_stake, 'stake', case when n = 1 then m.id end);
end $$;
create or replace function place_bet(p_match int, p_pick text, p_stake int) returns void
language sql security definer set search_path = public as
$$ select place(jsonb_build_array(jsonb_build_object('m', p_match, 'market', 'winner', 'pick', p_pick)), p_stake) $$;

create or replace function leg_result(p_match int, market text, pick text) returns text
language sql stable security definer set search_path = public as $$
  select case when status = 'void' then 'void' when status <> 'settled' then 'pending'
    when case market
      when 'winner' then pick = case when score_a > score_b then 'a' when score_a < score_b then 'b' else 'd' end
      when 'goals' then (score_a + score_b > 2) = (pick = 'over')
      when 'btts' then (score_a > 0 and score_b > 0) = (pick = 'yes')
      else pick = score_a || '-' || score_b end then 'won' else 'lost' end
  from matches where id = p_match $$;

create or replace function settle_bet(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare b bets; res text; o numeric; delta int; bal int;
begin
  select * into b from bets where id = p_id for update;
  if b.status = 'cancelled' then return; end if;
  o := b.odds;
  if b.market = 'champion' then
    res := case when cfg('champion') = 0 then 'pending' when cfg('champion') < 0 then 'void'
      when b.pick = cfg('champion')::int::text then 'won' else 'lost' end;
  elsif b.market = 'acca' then
    select case when bool_or(r = 'lost') then 'lost' when bool_or(r = 'pending') then 'pending'
        when bool_and(r = 'void') then 'void' else 'won' end into res
    from (select leg_result(match_id, market, pick) r from acca_legs where bet_id = b.id) x;
    o := 1;  -- void legs count as 1.00
    declare l record; begin
      for l in select * from acca_legs where bet_id = b.id loop
        if leg_result(l.match_id, l.market, l.pick) <> 'void' then o := o * l.odds; end if;
      end loop;
    end;
  else res := leg_result(b.match_id, b.market, b.pick);
  end if;
  select coins into bal from profiles where id = b.user_id for update;
  delta := greatest(case res when 'won' then floor(b.stake * o) when 'void' then b.stake else 0 end - b.paid, -bal);
  if delta <> 0 then
    perform move_coins(b.user_id, delta, case when delta < 0 then 'reversal' when res = 'void' then 'refund' else 'payout' end, b.match_id);
  end if;
  update bets set status = res, paid = paid + delta where id = b.id;
end $$;

create or replace function resolve_match(p_match int, p_a int, p_b int) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; r record; bal int; res text;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if (p_a is null) <> (p_b is null) then raise exception 'Enter both scores'; end if;
  select * into m from matches where id = p_match for update;
  if m.id is null then raise exception 'No such match'; end if;
  if (m.status = 'settled' and m.score_a = p_a and m.score_b = p_b) or (m.status = 'void' and p_a is null) then return; end if;
  update matches set score_a = p_a, score_b = p_b, status = case when p_a is null then 'void' else 'settled' end where id = m.id;
  for r in select id from bets where status <> 'cancelled'
      and (match_id = m.id or id in (select bet_id from acca_legs where match_id = m.id)) order by id loop
    perform settle_bet(r.id);
  end loop;
  res := case when p_a > p_b then 'a' when p_a < p_b then 'b' else 'd' end;
  for r in select p.id, p.player_id from profiles p where p.player_id in (m.a, m.b)
      or exists (select 1 from ledger where user_id = p.id and match_id = m.id and reason = 'player') loop
    select coins into bal from profiles where id = r.id for update;
    bal := greatest(case when p_a is null or r.player_id is null or r.player_id not in (m.a, m.b) then 0
        when res = 'd' then cfg('player_draw') when (res = 'a') = (r.player_id = m.a) then cfg('player_win') else cfg('player_loss') end
      - coalesce((select sum(amount) from ledger where user_id = r.id and match_id = m.id and reason = 'player'), 0), -bal);
    if bal <> 0 then perform move_coins(r.id, bal::int, 'player', m.id); end if;
  end loop;
  perform recalc();
end $$;

create or replace function set_champion(p int) returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform need_admin(concat('Tournament winner: ', coalesce((select name from players where id = p), p::text)));
  if p > 0 and not exists (select 1 from players where id = p) then raise exception 'Unknown player'; end if;
  update settings set value = p where key = 'champion';
  for r in select id from bets where market = 'champion' and status <> 'cancelled' order by id loop perform settle_bet(r.id); end loop;
end $$;

create or replace function cancel_bet(p_bet bigint) returns void language plpgsql security definer set search_path = public as $$
declare t bets;
begin
  select * into t from bets where id = p_bet and user_id = auth.uid() and status = 'pending' for update;
  if t.id is null then raise exception 'No pending bet found'; end if;
  if (t.market = 'champion' and not champion_is_open()) or exists (select 1 from matches m where not is_open(m)
      and (m.id = t.match_id or m.id in (select match_id from acca_legs where bet_id = t.id)))
    then raise exception 'A match on this bet is locked'; end if;
  update bets set status = 'cancelled' where id = t.id;
  perform move_coins(t.user_id, t.stake, 'refund', t.match_id);
end $$;

create or replace function admin_user(u uuid, p_suspended boolean, p_player int) returns void
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  perform need_admin(concat('User ', (select username from profiles where id = u), ': suspended=', p_suspended,
    ', player=', (select name from players where id = p_player)));
  update profiles set suspended = p_suspended, player_id = p_player where id = u;
  for t in update bets b set status = 'cancelled' where b.user_id = u and b.status = 'pending' and p_player is not null
      and (b.market = 'champion' or exists (select 1 from matches m where p_player in (m.a, m.b)
        and (m.id = b.match_id or m.id in (select match_id from acca_legs where bet_id = b.id))))
    returning b.stake, b.match_id
  loop perform move_coins(u, t.stake, 'refund', t.match_id); end loop;
end $$;

create or replace function admin_setting(k text, v numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if v is null or k = 'champion'
    or (k = 'draw_chance' and v not between 0.05 and 0.6)
    or (k like 'odds\_%' and v not between 1.01 and 1000)
    or (k = 'champion_open' and v not in (0, 1))
    or (k <> 'draw_chance' and k not like 'odds\_%' and (v < 0 or v <> floor(v)))
    or (k = 'min_stake' and (v < 1 or v > cfg('max_stake'))) or (k = 'max_stake' and v < cfg('min_stake'))
    then raise exception 'That value is not allowed'; end if;
  perform need_admin(concat('Setting ', k, ' = ', v));
  update settings set value = v where key = k;
  perform recalc();
end $$;

create or replace function guard_fixture() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (old.a, old.b) <> (new.a, new.b) and exists (select 1 from acca_legs where match_id = old.id)
    then raise exception 'This match has bets, so only the date can change'; end if;
  return new;
end $$;
drop trigger if exists fixture_guard on matches;
create trigger fixture_guard before update on matches for each row execute function guard_fixture();

create or replace function leaderboard(p_week boolean)
returns table (name text, played bigint, won bigint, profit bigint)
language sql stable security definer set search_path = public as $$
  select p.display_name, count(*), count(*) filter (where b.status = 'won'), sum(b.paid - b.stake)::bigint
  from bets b join profiles p on p.id = b.user_id
  where b.status in ('won','lost') and not p.suspended and (not p_week or b.settled_at >=
      date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')
  group by p.id order by 4 desc, 3 desc, 1 limit 50 $$;

revoke execute on function champion_is_open(), place(jsonb,int), leg_result(int,text,text), settle_bet(bigint),
  set_champion(int), guard_fixture() from public, anon, authenticated;
grant execute on function champion_is_open(), place(jsonb,int), set_champion(int) to authenticated;
commit;
