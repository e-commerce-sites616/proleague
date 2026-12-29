-- Run after 007. Keeps all data; safe to run again.
begin;
alter table matches add column if not exists kickoff timestamptz;
-- existing accounts stay approved; new ones wait for an admin
alter table profiles add column if not exists approved boolean not null default true;
alter table profiles alter column approved set default false;

create or replace function closes_at(m matches) returns timestamptz language sql stable set search_path = public as
$$ select coalesce(m.kickoff, (m.play_by + time '23:59') at time zone 'Africa/Lagos') $$;
create or replace function is_open(m matches) returns boolean language sql stable set search_path = public as $$
  select m.status = 'open' and now() < closes_at(m)
    and not exists (select 1 from matches e where e.id < m.id and e.status in ('open','locked')
      and (e.a in (m.a, m.b) or e.b in (m.a, m.b))) $$;
create or replace function champion_is_open() returns boolean language sql stable security definer set search_path = public as $$
  select cfg('champion') = 0 and (cfg('champion_open') = 1 or not exists (select 1 from matches m
    where m.status <> 'open' or now() >= closes_at(m))) $$;

create or replace function set_kickoff(p_id int, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform need_admin(concat('Match ', p_id, ' kick-off ', p_at));
  update matches set kickoff = p_at, play_by = (p_at at time zone 'Africa/Lagos')::date
  where id = p_id and status in ('open','locked');
end $$;
-- changing only the date clears the old kick-off time
create or replace function clear_kickoff() returns trigger language plpgsql as $$
begin
  if new.play_by <> old.play_by and new.kickoff is not distinct from old.kickoff then new.kickoff := null; end if;
  return new;
end $$;
drop trigger if exists kickoff_clear on matches;
create trigger kickoff_clear before update on matches for each row execute function clear_kickoff();

create or replace function need_approval() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not (select approved or is_admin from profiles where id = new.user_id)
    then raise exception 'An admin has to approve your account first'; end if;
  return new;
end $$;
drop trigger if exists approved_only on bets;
drop trigger if exists approved_only on claims;
drop trigger if exists approved_only on promo_uses;
create trigger approved_only before insert on bets for each row execute function need_approval();
create trigger approved_only before insert on claims for each row execute function need_approval();
create trigger approved_only before insert on promo_uses for each row execute function need_approval();
create or replace function admin_approve(u uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need_admin(concat('Approved ', (select username from profiles where id = u)));
  update profiles set approved = true where id = u;
end $$;

revoke execute on function closes_at(matches), set_kickoff(int,timestamptz), clear_kickoff(), need_approval(), admin_approve(uuid) from public, anon, authenticated;
grant execute on function set_kickoff(int,timestamptz), admin_approve(uuid) to authenticated;
commit;
