-- Run after 010. Keeps all users, bets and balances; safe to run again.
-- Adds: delete matches that have bets, disqualify players, and an editable bracket.
begin;

-- A deleted match is hidden, not erased, so bet history and coin records stay correct.
alter table matches add column if not exists removed boolean not null default false,
  add column if not exists round int,     -- 1 = round of 16 ... 4 = final
  add column if not exists slot int,      -- position inside the round, from the top
  add column if not exists advance int references players;  -- admin's choice of who goes through
alter table players add column if not exists disqualified boolean not null default false;
-- a bet with a note was refunded for good and is never settled again
alter table bets add column if not exists note text;

drop index if exists one_second_leg;
create unique index one_second_leg on matches (first_leg) where not removed;

-- Where a new tie belongs: the round after the players' previous ties, under the same branch
create or replace function place_tie(p_id int) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; prev matches; r int; s int;
begin
  select * into m from matches where id = p_id;
  if m.round is not null or m.first_leg is not null then return; end if;
  select * into prev from matches x where x.id < m.id and x.first_leg is null and not x.removed and x.round is not null
    and (x.a in (m.a, m.b) or x.b in (m.a, m.b)) order by x.round desc, x.slot limit 1;
  r := coalesce(prev.round + 1, 1);
  if r > 4 then return; end if;
  select g into s from generate_series(1, 16 >> r) g where not exists (select 1 from matches x
      where x.round = r and x.slot = g and x.first_leg is null and not x.removed)
    order by (g <> coalesce((prev.slot + 1) / 2, g)), g limit 1;
  if s is not null then update matches set round = r, slot = s where id = m.id or first_leg = m.id; end if;
end $$;

-- Existing fixtures take the positions the old bracket showed them in
do $$
declare t record;
begin
  for t in select id from matches f where first_leg is null and not removed and round is null
      and (status <> 'void' or exists (select 1 from matches s where s.first_leg = f.id and s.status <> 'void'))
    order by id loop
    perform place_tie(t.id);
  end loop;
  update matches s set round = f.round, slot = f.slot from matches f
    where s.first_leg = f.id and not s.removed and s.round is null;
end $$;
drop index if exists one_tie_per_slot;
create unique index one_tie_per_slot on matches (round, slot) where first_leg is null and not removed and round is not null;

create or replace function seat_match() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.first_leg is not null then
    update matches s set round = f.round, slot = f.slot from matches f where s.id = new.id and f.id = new.first_leg;
  else perform place_tie(new.id);
  end if;
  return null;
end $$;
drop trigger if exists seat_match on matches;
create trigger seat_match after insert on matches for each row execute function seat_match();

create or replace function guard_removed() returns trigger language plpgsql as $$
begin
  if old.removed then
    if (old.status, old.score_a, old.score_b, old.a, old.b, old.play_by, old.kickoff)
        is distinct from (new.status, new.score_a, new.score_b, new.a, new.b, new.play_by, new.kickoff)
      then raise exception 'That match was deleted'; end if;
  end if;
  return new;
end $$;
drop trigger if exists removed_guard on matches;
create trigger removed_guard before update on matches for each row execute function guard_removed();

create or replace function sync_second_leg() returns trigger language plpgsql security definer set search_path = public as $$
declare leg int;
begin
  select id into leg from matches where first_leg = new.id and not removed;
  if leg is not null and (old.a, old.b) <> (new.a, new.b) then
    if exists (select 1 from bets where match_id = leg) or exists (select 1 from acca_legs where match_id = leg)
      then raise exception 'The second leg has bets, so players cannot change'; end if;
    update matches set a = new.b, b = new.a where id = leg;
  end if;
  return new;
end $$;

-- Who goes through a tie, or null while it is undecided
create or replace function tie_winner(p_tie int) returns int language plpgsql stable set search_path = public as $$
declare f matches; s matches; x int := 0; y int := 0;
begin
  select * into f from matches where id = p_tie;
  if f.advance is not null then return f.advance; end if;
  select * into s from matches where first_leg = f.id and not removed;
  if f.status in ('open','locked') or coalesce(s.status, '') in ('open','locked') then return null; end if;
  if f.status <> 'settled' and coalesce(s.status, '') <> 'settled' then return null; end if;
  if f.status = 'settled' then x := f.score_a; y := f.score_b; end if;
  if s.status = 'settled' then x := x + s.score_b; y := y + s.score_a; end if;
  return case when x > y then f.a when y > x then f.b when s.id is null then f.pen_winner else s.pen_winner end;
end $$;

create or replace function leg_result(p_match int, market text, pick text) returns text
language plpgsql stable security definer set search_path = public as $$
declare f matches; s matches; x int; y int;
begin
  select * into f from matches where id = p_match;
  if market = 'qualify' then
    select * into s from matches where first_leg = f.id and not removed;
    if f.removed or f.advance is not null or f.status = 'void' or s.status = 'void' then return 'void'; end if;
    if s.id is null or f.status <> 'settled' or s.status <> 'settled' then return 'pending'; end if;
    x := f.score_a + s.score_b; y := f.score_b + s.score_a;
    if x = y and s.pen_winner is null then return 'pending'; end if;
    return case when pick::int = (case when x > y then f.a when y > x then f.b else s.pen_winner end) then 'won' else 'lost' end;
  end if;
  if f.status = 'void' then return 'void'; elsif f.status <> 'settled' then return 'pending'; end if;
  return case when case market
      when 'winner' then pick = case when f.score_a > f.score_b then 'a' when f.score_a < f.score_b then 'b' else 'd' end
      when 'goals' then (f.score_a + f.score_b > 2) = (pick = 'over')
      when 'btts' then (f.score_a > 0 and f.score_b > 0) = (pick = 'yes')
      else pick = f.score_a || '-' || f.score_b end then 'won' else 'lost' end;
end $$;

create or replace function settle_bet(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare b bets; l record; res text; o numeric; delta int; bal int;
begin
  select * into b from bets where id = p_id for update;
  if b.status = 'cancelled' or b.note is not null then return; end if;
  o := b.odds;
  if b.market = 'champion' then
    res := case when cfg('champion') = 0 then 'pending' when cfg('champion') < 0 then 'void'
      when b.pick = cfg('champion')::int::text then 'won' else 'lost' end;
  elsif b.market = 'acca' then
    select case when bool_or(r = 'lost') then 'lost' when bool_or(r = 'pending') then 'pending'
        when bool_and(r = 'void') then 'void' else 'won' end into res
    from (select leg_result(match_id, market, pick) r from acca_legs where bet_id = b.id) x;
    o := 1;  -- void legs count as 1.00
    for l in select * from acca_legs where bet_id = b.id loop
      if leg_result(l.match_id, l.market, l.pick) <> 'void' then o := o * l.odds; end if;
    end loop;
  else res := leg_result(b.match_id, b.market, b.pick);
  end if;
  select coins into bal from profiles where id = b.user_id for update;
  delta := greatest(case res when 'won' then floor(b.stake * o) when 'void' then b.stake else 0 end - b.paid, -bal);
  if delta <> 0 then
    perform move_coins(b.user_id, delta, case when delta < 0 then 'reversal' when res = 'void' then 'refund' else 'payout' end, b.match_id);
  end if;
  update bets set status = res, paid = paid + delta where id = b.id;
end $$;

create or replace function settle_tie() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; t int := coalesce(new.first_leg, new.id);
begin
  -- a changed score cancels any earlier penalty result
  if (old.status, old.score_a, old.score_b) is distinct from (new.status, new.score_a, new.score_b) then
    update matches set pen_winner = null where (first_leg = t or id = t) and pen_winner is not null and not removed;
  end if;
  for r in select id from bets where market = 'qualify' and match_id = t and status <> 'cancelled' order by id loop
    perform settle_bet(r.id);
  end loop;
  return null;
end $$;

-- Penalties work for two-legged ties and for single matches such as the final
create or replace function set_pens(p_match int, p_winner int) returns void
language plpgsql security definer set search_path = public as $$
declare s matches; f matches;
begin
  select * into s from matches where id = p_match and not removed;
  if s.first_leg is null then
    if s.id is null or s.status <> 'settled' or s.score_a <> s.score_b or p_winner not in (s.a, s.b)
      or exists (select 1 from matches where first_leg = s.id and not removed)
      then raise exception 'Penalties need a finished match that ended level'; end if;
  else
    select * into f from matches where id = s.first_leg;
    if s.status <> 'settled' or f.status <> 'settled' or f.score_a + s.score_b <> f.score_b + s.score_a
      or p_winner not in (f.a, f.b) then raise exception 'Penalties need two finished legs, level on aggregate'; end if;
  end if;
  perform need_admin(concat('Penalties for match ', p_match, ': player ', p_winner));
  update matches set pen_winner = p_winner where id = p_match;
end $$;

-- "Earlier" now follows the bracket, so re-making an old tie does not block later ones
create or replace function is_open(m matches) returns boolean language sql stable set search_path = public as $$
  select m.status = 'open' and not m.removed and now() < closes_at(m)
    and not exists (select 1 from matches e where e.id <> m.id and not e.removed and e.status in ('open','locked')
      and (coalesce(e.round, 9), (e.first_leg is not null)::int, e.id) < (coalesce(m.round, 9), (m.first_leg is not null)::int, m.id)
      and (e.a in (m.a, m.b) or e.b in (m.a, m.b))) $$;

create or replace function champion_is_open() returns boolean language sql stable security definer set search_path = public as $$
  select cfg('champion') = 0 and (cfg('champion_open') = 1 or not exists (select 1 from matches m
    where not m.removed and (m.status <> 'open' or now() >= closes_at(m)))) $$;

create or replace function qualify_offers() returns table (tie int, odds_a numeric, odds_b numeric)
language sql stable security definer set search_path = public as $$
  select id, greatest(1.05, round(1 / p, 2)), greatest(1.05, round(1 / (1 - p), 2)) from (
    select f.id, least(0.92, greatest(0.08, strength(f.a)::numeric / (strength(f.a) + strength(f.b))
      + case when f.status = 'settled' then 0.18 * (f.score_a - f.score_b) else 0 end)) p
    from matches f join matches s on s.first_leg = f.id and not s.removed
    where not f.removed and f.advance is null and (is_open(f) or (f.status = 'settled' and is_open(s)))) t $$;

create or replace function no_disqualified_champion() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.market = 'champion' and exists (select 1 from players where id::text = new.pick and disqualified)
    then raise exception 'That player has been disqualified'; end if;
  return new;
end $$;
drop trigger if exists champion_dq on bets;
create trigger champion_dq before insert on bets for each row execute function no_disqualified_champion();

-- Refund and close every "who goes through" bet on a tie
create or replace function drop_qualify(p_tie int, why text) returns void
language plpgsql security definer set search_path = public as $$
declare b bets;
begin
  for b in select * from bets where match_id = p_tie and market = 'qualify' and status <> 'cancelled' and note is null order by id for update loop
    perform refund_bet(b.id, why);
  end loop;
end $$;

create or replace function refund_bet(p_id bigint, why text) returns void
language plpgsql security definer set search_path = public as $$
declare b bets; delta int; bal int;
begin
  select * into b from bets where id = p_id for update;
  select coins into bal from profiles where id = b.user_id for update;
  delta := greatest(b.stake - b.paid, -bal);
  if delta <> 0 then
    perform move_coins(b.user_id, delta, case when delta < 0 then 'reversal' else 'refund' end, b.match_id);
  end if;
  update bets set status = 'void', paid = paid + delta, note = why where id = b.id;
end $$;

-- Delete one match (internal). Refunds its bets and takes back its match rewards.
create or replace function remove_leg(p_id int) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; b record;
begin
  select * into m from matches where id = p_id and not removed for update;
  if m.id is null then return; end if;
  perform resolve_match(m.id, null, null);
  for b in select id from bets where match_id = m.id and market <> 'qualify' and status = 'void' and note is null loop
    update bets set note = 'Match deleted' where id = b.id;
  end loop;
  update matches set removed = true, pen_winner = null where id = m.id;
end $$;

-- Delete a whole tie, or only the second leg if that is what was picked (internal)
create or replace function remove_match(p_id int) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; leg record; t int;
begin
  select * into m from matches where id = p_id and not removed;
  if m.id is null then raise exception 'That match is already deleted'; end if;
  t := coalesce(m.first_leg, m.id);
  perform drop_qualify(t, 'Match deleted');
  if m.first_leg is null then
    for leg in select id from matches where first_leg = m.id and not removed loop perform remove_leg(leg.id); end loop;
  end if;
  perform remove_leg(m.id);
end $$;

create or replace function admin_remove_match(p_id int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_admin((select concat('Deleted match: ', x.name, ' v ', y.name) from matches m
    join players x on x.id = m.a join players y on y.id = m.b where m.id = p_id));
  perform remove_match(p_id);
  perform recalc();
end $$;
-- old entry point keeps working
create or replace function admin_delete(kind text, p_id int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if kind = 'match' then perform admin_remove_match(p_id); return; end if;
  if not is_admin() then raise exception 'Admins only'; end if;
  if exists (select 1 from matches where p_id in (a, b)) or exists (select 1 from profiles where player_id = p_id)
    or exists (select 1 from bets where market in ('champion','qualify') and pick = p_id::text)
    then raise exception 'This player has history. Use Disqualify instead.'; end if;
  perform need_admin(concat('Deleted player ', (select name from players where id = p_id)));
  delete from players where id = p_id;
end $$;

-- Put a fixture in a bracket position (internal). Two nulls empty the position.
create or replace function put_tie(p_round int, p_slot int, p_a int, p_b int, p_date1 date, p_date2 date) returns void
language plpgsql security definer set search_path = public as $$
declare f matches; s matches; nid int;
begin
  if p_round not between 1 and 4 or p_slot not between 1 and (16 >> p_round) then raise exception 'No such bracket position'; end if;
  select * into f from matches where round = p_round and slot = p_slot and first_leg is null and not removed for update;
  if p_a is null and p_b is null then
    if f.id is not null then perform remove_match(f.id); end if;
    return;
  end if;
  if p_a is null or p_b is null or p_a = p_b then raise exception 'Pick two different players'; end if;
  if p_date1 is null then raise exception 'Pick a match date'; end if;
  if p_date2 < p_date1 then raise exception 'The second leg cannot be before the first'; end if;
  if (select count(*) from players where id in (p_a, p_b) and not disqualified) <> 2
    and (f.id is null or (f.a, f.b) <> (p_a, p_b)) then raise exception 'A disqualified player cannot be added'; end if;
  if exists (select 1 from matches x where x.round = p_round and x.first_leg is null and not x.removed
      and x.slot <> p_slot and (x.a in (p_a, p_b) or x.b in (p_a, p_b)))
    then raise exception 'One of those players already has a match in this round'; end if;

  if f.id is not null and (f.a, f.b) = (p_a, p_b) then  -- same players: only dates change, bets stay
    select * into s from matches where first_leg = f.id and not removed;
    update matches set play_by = p_date1 where id = f.id and status in ('open','locked');
    if s.id is not null and p_date2 is null then
      perform drop_qualify(f.id, 'Second leg removed');
      perform remove_leg(s.id);
    elsif s.id is not null then
      update matches set play_by = p_date2 where id = s.id and status in ('open','locked');
    elsif p_date2 is not null then
      insert into matches (a, b, play_by, first_leg) values (f.b, f.a, p_date2, f.id);
    end if;
    return;
  end if;

  if f.id is not null then perform remove_match(f.id); end if;
  insert into matches (a, b, play_by, round, slot) values (p_a, p_b, p_date1, p_round, p_slot) returning id into nid;
  if p_date2 is not null then insert into matches (a, b, play_by, first_leg) values (p_b, p_a, p_date2, nid); end if;
end $$;

create or replace function admin_set_tie(p_round int, p_slot int, p_a int, p_b int, p_date1 date, p_date2 date) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_admin(concat('Bracket ', case p_round when 1 then 'round of 16' when 2 then 'quarter-final' when 3 then 'semi-final' else 'final' end,
    ' ', p_slot, ': ', coalesce((select name from players where id = p_a) || ' v ' || (select name from players where id = p_b), 'emptied')));
  perform put_tie(p_round, p_slot, p_a, p_b, p_date1, p_date2);
  perform recalc();
end $$;

-- Swap two positions in a round. No bets change.
create or replace function admin_move_tie(p_round int, p_from int, p_to int) returns void
language plpgsql security definer set search_path = public as $$
declare x int; y int;
begin
  if p_to not between 1 and (16 >> p_round) or p_from = p_to then raise exception 'Pick another position'; end if;
  select id into x from matches where round = p_round and slot = p_from and first_leg is null and not removed;
  if x is null then raise exception 'That position is empty'; end if;
  select id into y from matches where round = p_round and slot = p_to and first_leg is null and not removed;
  perform need_admin(concat('Bracket: moved position ', p_from, ' to ', p_to, ' in round ', p_round));
  update matches set slot = null where id = x;
  update matches set slot = p_from where (id = y or first_leg = y) and not removed;
  update matches set slot = p_to where (id = x or first_leg = x) and not removed;
end $$;

-- Decide who goes through (walkover, forfeit, wrong result). Null goes back to the scores.
create or replace function force_advance(p_tie int, p_winner int) returns void
language plpgsql security definer set search_path = public as $$
declare f matches; leg record;
begin
  select * into f from matches where id = p_tie and first_leg is null and not removed for update;
  if f.id is null then raise exception 'No such tie'; end if;
  update matches set advance = p_winner where id = f.id;
  if p_winner is null then return; end if;
  perform drop_qualify(f.id, 'Decided by admin');
  for leg in select id from matches where (id = f.id or first_leg = f.id) and not removed and status in ('open','locked') order by id loop
    perform resolve_match(leg.id, null, null);
  end loop;
end $$;

create or replace function admin_set_advance(p_tie int, p_winner int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_admin(concat('Tie ', (select x.name || ' v ' || y.name from matches m join players x on x.id = m.a
    join players y on y.id = m.b where m.id = p_tie), ': ', coalesce((select name from players where id = p_winner) || ' goes through', 'decided by scores again')));
  perform force_advance(p_tie, p_winner);
  perform recalc();
end $$;

-- p_mode: walkover (opponent goes through), replace (another player takes the place), remove (empty the match)
create or replace function admin_disqualify(p_player int, p_mode text, p_replacement int default null) returns void
language plpgsql security definer set search_path = public as $$
declare f matches; bt record; who text; won int; d1 date; d2 date; na int; nb int;
begin
  select name into who from players where id = p_player;
  if who is null then raise exception 'No such player'; end if;
  if p_mode not in ('walkover','replace','remove') then raise exception 'Unknown option'; end if;
  if p_mode = 'replace' and (p_replacement is null or p_replacement = p_player
      or not exists (select 1 from players where id = p_replacement and not disqualified))
    then raise exception 'Pick a replacement player'; end if;
  perform need_admin(concat('Disqualified ', who, ' (', p_mode,
    ')', ', replaced by ' || (select name from players where id = p_replacement and p_mode = 'replace')));
  update players set disqualified = true where id = p_player;

  for bt in select id from bets where market = 'champion' and pick = p_player::text and status = 'pending' loop
    perform refund_bet(bt.id, 'Player disqualified');
  end loop;

  -- the furthest tie this player has reached
  select * into f from matches where first_leg is null and not removed and p_player in (a, b)
    order by coalesce(round, 0) desc, id desc limit 1;
  if f.id is not null then
    won := tie_winner(f.id);
    if won is not null and won <> p_player then null;  -- already out: history stays as it is
    elsif p_mode = 'walkover' then
      perform force_advance(f.id, case when f.a = p_player then f.b else f.a end);
    elsif p_mode = 'replace' and won = p_player then
      perform force_advance(f.id, p_replacement);
    elsif p_mode = 'replace' then
      if f.round is null then raise exception 'That match is not in the bracket. Delete it, then add a new one.'; end if;
      d1 := f.play_by;
      select play_by into d2 from matches where first_leg = f.id and not removed;
      na := case when f.a = p_player then p_replacement else f.a end;
      nb := case when f.b = p_player then p_replacement else f.b end;
      perform put_tie(f.round, f.slot, na, nb, d1, d2);
    elsif won is null then
      perform remove_match(f.id);
    end if;
  end if;
  perform recalc();
end $$;

create or replace function admin_reinstate(p_player int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_admin(concat('Reinstated ', (select name from players where id = p_player)));
  update players set disqualified = false where id = p_player;
end $$;

revoke execute on function place_tie(int), seat_match(), guard_removed(), tie_winner(int), drop_qualify(int,text), refund_bet(bigint,text),
  remove_leg(int), remove_match(int), put_tie(int,int,int,int,date,date), force_advance(int,int), no_disqualified_champion(),
  admin_remove_match(int), admin_set_tie(int,int,int,int,date,date), admin_move_tie(int,int,int), admin_set_advance(int,int),
  admin_disqualify(int,text,int), admin_reinstate(int) from public, anon, authenticated;
grant execute on function admin_remove_match(int), admin_set_tie(int,int,int,int,date,date), admin_move_tie(int,int,int),
  admin_set_advance(int,int), admin_disqualify(int,text,int), admin_reinstate(int) to authenticated;
commit;
