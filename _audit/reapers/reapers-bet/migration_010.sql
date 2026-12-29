-- Run after 009. Keeps all data; safe to run again. Bets already placed keep their odds.
begin;
-- Expected goals for p against q, pulled towards 1.5 until there are enough results
create or replace function expected_goals(p int, q int) returns numeric language sql stable set search_path = public as $$
  select ((select (coalesce(sum(case when a = p then score_a else score_b end),0) + 4.5) / (count(*) + 3)
             from matches where status = 'settled' and p in (a,b))
        + (select (coalesce(sum(case when a = q then score_b else score_a end),0) + 4.5) / (count(*) + 3)
             from matches where status = 'settled' and q in (a,b))) / 2 $$;
create or replace function pois(k int, l numeric) returns numeric language sql immutable as
$$ select exp(-l) * power(l, k) / factorial(k) $$;

create or replace function market_odds(m matches, market text, pick text) returns numeric
language plpgsql stable set search_path = public as $$
declare x numeric := expected_goals(m.a, m.b); y numeric := expected_goals(m.b, m.a); pr numeric; under numeric; both_score numeric;
begin
  under := pois(0, x+y) + pois(1, x+y) + pois(2, x+y);
  both_score := (1 - exp(-x)) * (1 - exp(-y));
  if market = 'goals' then pr := case pick when 'under' then under when 'over' then 1 - under end;
  elsif market = 'btts' then pr := case pick when 'yes' then both_score when 'no' then 1 - both_score end;
  elsif market = 'score' and pick ~ '^(0|[1-9][0-9]?)-(0|[1-9][0-9]?)$' then
    pr := pois(least(split_part(pick,'-',1)::int, 30), x) * pois(least(split_part(pick,'-',2)::int, 30), y);
  end if;
  if pr is null then return null; end if;
  return round(least(greatest(0.92 / greatest(pr, 0.001), 1.05), 50), 2);
end $$;

create or replace function all_odds() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(m.id, (select jsonb_object_agg(k, market_odds(m, mk, pk)) from (
      values ('goals_over','goals','over'), ('goals_under','goals','under'), ('btts_yes','btts','yes'), ('btts_no','btts','no')
      union all select i||'-'||j, 'score', i||'-'||j from generate_series(0,9) i, generate_series(0,9) j) v(k,mk,pk))), '{}')
  from matches m where m.status in ('open','locked') $$;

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
    o := case when l.market = 'winner' then case l.pick when 'a' then m.odds_a when 'd' then m.odds_d when 'b' then m.odds_b end
      else market_odds(m, l.market, l.pick) end;
    if o is null then raise exception 'Invalid selection'; end if;
    total := total * o;
    if n > 1 then insert into acca_legs values (bid, m.id, l.market, l.pick, o); end if;
  end loop;
  update bets set odds = total where id = bid;
  perform move_coins(me.id, -p_stake, 'stake', case when n = 1 then m.id end);
end $$;
revoke execute on function expected_goals(int,int), pois(int,numeric), market_odds(matches,text,text), all_odds() from public, anon, authenticated;
grant execute on function all_odds() to authenticated;
commit;
