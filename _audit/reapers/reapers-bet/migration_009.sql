-- Run after 008. Keeps all data; safe to run again.
begin;
create or replace function leg_result(p_match int, market text, pick text) returns text
language plpgsql stable security definer set search_path = public as $$
declare f matches; s matches; x int; y int;
begin
  select * into f from matches where id = p_match;
  if market = 'qualify' then
    select * into s from matches where first_leg = f.id;
    if f.status = 'void' or s.status = 'void' then return 'void'; end if;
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

-- Ties open for "who goes through", with current odds. A first-leg lead shifts the odds.
create or replace function qualify_offers() returns table (tie int, odds_a numeric, odds_b numeric)
language sql stable security definer set search_path = public as $$
  select id, greatest(1.05, round(1 / p, 2)), greatest(1.05, round(1 / (1 - p), 2)) from (
    select f.id, least(0.92, greatest(0.08, strength(f.a)::numeric / (strength(f.a) + strength(f.b))
      + case when f.status = 'settled' then 0.18 * (f.score_a - f.score_b) else 0 end)) p
    from matches f join matches s on s.first_leg = f.id
    where is_open(f) or (f.status = 'settled' and is_open(s))) t $$;

create or replace function place_qualify(p_tie int, p_pick int, p_stake int, p_odds numeric) returns void
language plpgsql security definer set search_path = public as $$
declare me profiles; f matches; o numeric;
begin
  select * into me from profiles where id = auth.uid() for update;
  if me.id is null or me.suspended then raise exception 'You cannot place bets'; end if;
  if p_stake is null or p_stake < cfg('min_stake') or p_stake > cfg('max_stake')
    then raise exception 'Stake must be % to %', cfg('min_stake'), cfg('max_stake'); end if;
  if p_stake > me.coins then raise exception 'Not enough coins'; end if;
  perform 1 from matches where id = p_tie or first_leg = p_tie for share;
  select * into f from matches where id = p_tie;
  if me.player_id in (f.a, f.b) then raise exception 'You cannot bet on your own tie'; end if;
  select case when p_pick = f.a then q.odds_a when p_pick = f.b then q.odds_b end into o from qualify_offers() q where q.tie = p_tie;
  if o is null then raise exception 'Betting is closed for this tie'; end if;
  if o <> p_odds then raise exception 'Odds changed, please try again'; end if;
  insert into bets (user_id, match_id, market, pick, stake, odds) values (me.id, f.id, 'qualify', p_pick::text, p_stake, o);
  perform move_coins(me.id, -p_stake, 'stake', f.id);
end $$;

create or replace function settle_tie() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; t int := coalesce(new.first_leg, new.id);
begin
  -- a changed score cancels any earlier penalty result
  if (old.status, old.score_a, old.score_b) is distinct from (new.status, new.score_a, new.score_b) then
    update matches set pen_winner = null where first_leg = t and pen_winner is not null;
  end if;
  for r in select id from bets where market = 'qualify' and match_id = t and status <> 'cancelled' order by id loop
    perform settle_bet(r.id);
  end loop;
  return null;
end $$;
drop trigger if exists tie_settle on matches;
create trigger tie_settle after update of status, score_a, score_b, pen_winner on matches for each row execute function settle_tie();

-- Everyone can see admin changes. Promo entries stay private so codes do not leak.
create or replace function public_log() returns table (at timestamptz, who text, what text)
language sql stable security definer set search_path = public as $$
  select l.created_at, coalesce(p.display_name, 'Admin'), l.details from admin_log l
  left join profiles p on p.id = l.admin_id where l.details not like 'Promo %' order by l.id desc limit 100 $$;

revoke execute on function qualify_offers(), place_qualify(int,int,int,numeric), settle_tie(), public_log() from public, anon, authenticated;
grant execute on function qualify_offers(), place_qualify(int,int,int,numeric), public_log() to authenticated;
commit;
