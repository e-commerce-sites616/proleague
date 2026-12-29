-- Run after 006. Keeps all data; safe to run again.
begin;
alter table matches add column if not exists first_leg int references matches on delete cascade,
  add column if not exists pen_winner int references players;
create unique index if not exists one_second_leg on matches (first_leg);

create or replace function admin_second_leg(p_id int, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare m matches;
begin
  select * into m from matches where id = p_id and first_leg is null;
  if m.id is null or p_date is null or p_date < m.play_by then raise exception 'Pick a first leg and a date on or after it'; end if;
  perform need_admin(concat('Second leg for match ', p_id, ' on ', p_date));
  insert into matches (a, b, play_by, first_leg) values (m.b, m.a, p_date, m.id);
  perform recalc();
end $$;

create or replace function sync_second_leg() returns trigger language plpgsql security definer set search_path = public as $$
declare leg int;
begin
  select id into leg from matches where first_leg = new.id;
  if leg is not null and (old.a, old.b) <> (new.a, new.b) then
    if exists (select 1 from bets where match_id = leg) or exists (select 1 from acca_legs where match_id = leg)
      then raise exception 'The second leg has bets, so players cannot change'; end if;
    update matches set a = new.b, b = new.a where id = leg;
  end if;
  return new;
end $$;
drop trigger if exists second_leg_sync on matches;
create trigger second_leg_sync after update of a, b on matches for each row execute function sync_second_leg();

-- Penalty winner, only when the aggregate is level
create or replace function set_pens(p_match int, p_winner int) returns void
language plpgsql security definer set search_path = public as $$
declare s matches; f matches;
begin
  select * into s from matches where id = p_match;
  select * into f from matches where id = s.first_leg;
  if f.id is null or s.status <> 'settled' or f.status <> 'settled' or f.score_a + s.score_b <> f.score_b + s.score_a
    or p_winner not in (f.a, f.b) then raise exception 'Penalties need two finished legs, level on aggregate'; end if;
  perform need_admin(concat('Penalties for match ', p_match, ': player ', p_winner));
  update matches set pen_winner = p_winner where id = p_match;
end $$;

create or replace function admin_role(u uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if u = auth.uid() then raise exception 'You cannot change your own admin access'; end if;
  perform need_admin(concat(case when p_admin then 'Made admin: ' else 'Removed admin: ' end, (select username from profiles where id = u)));
  update profiles set is_admin = p_admin where id = u;
end $$;

revoke execute on function admin_second_leg(int,date), sync_second_leg(), set_pens(int,int), admin_role(uuid,boolean) from public, anon, authenticated;
grant execute on function admin_second_leg(int,date), set_pens(int,int), admin_role(uuid,boolean) to authenticated;

-- Second legs for existing fixtures, two days after the first
insert into matches (a, b, play_by, first_leg)
select m.b, m.a, m.play_by + 2, m.id from matches m
where m.first_leg is null and m.status <> 'void' and not exists (select 1 from matches x
  where x.id <> m.id and least(x.a,x.b) = least(m.a,m.b) and greatest(x.a,x.b) = greatest(m.a,m.b))
order by m.id;
select recalc();
commit;
