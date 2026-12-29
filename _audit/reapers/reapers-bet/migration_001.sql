-- Safe on the live database: no tables dropped, safe to run again.
begin;

-- 1. Let signed-in users read (row-level security still limits the rows)
grant usage on schema public to authenticated;
grant select on players, matches, profiles, bets, ledger to authenticated;

-- 2. Accounts created before schema.sql have no profile yet
do $$
declare u record;
begin
  for u in select id, lower(split_part(email,'@',1)) un, raw_user_meta_data->>'username' dn
    from auth.users where email like '%@example.com'
      and lower(split_part(email,'@',1)) ~ '^[a-z0-9_]{3,20}$'
      and id not in (select id from profiles)
  loop
    insert into profiles (id, username, display_name)
    values (u.id, u.un, case when lower(u.dn) = u.un then u.dn else u.un end);
    perform move_coins(u.id, 1000, 'welcome');
  end loop;
end $$;

-- 3. Settle by difference: (what the new result owes) minus (what was already kept)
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
      select id, case when res = 'd' then 100 when (res = 'a') = (player_id = m.a) then 150 else 50 end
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
commit;
