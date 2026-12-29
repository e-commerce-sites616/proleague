-- Run after 005. Keeps all data; safe to run again.
begin;
create table if not exists announcements (id serial primary key, body text not null, active boolean not null default true,
  created_at timestamptz not null default now());
create table if not exists activity (id bigserial primary key, body text not null, created_at timestamptz not null default now());
alter table matches add column if not exists prev_a numeric, add column if not exists prev_d numeric, add column if not exists prev_b numeric;
alter table announcements enable row level security;
alter table activity enable row level security;
drop policy if exists read on announcements;
drop policy if exists read on activity;
create policy read on announcements for select to authenticated using (active or is_admin());
create policy read on activity for select to authenticated using (true);
revoke insert, update, delete, truncate on announcements, activity from anon, authenticated;
grant select on announcements, activity to authenticated;

create or replace function keep_prev_odds() returns trigger language plpgsql as $$
begin
  if new.odds_a is distinct from old.odds_a then new.prev_a := old.odds_a; end if;
  if new.odds_d is distinct from old.odds_d then new.prev_d := old.odds_d; end if;
  if new.odds_b is distinct from old.odds_b then new.prev_b := old.odds_b; end if;
  return new;
end $$;
drop trigger if exists prev_odds on matches;
create trigger prev_odds before update on matches for each row execute function keep_prev_odds();

create or replace function feed_bet() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := (select display_name from profiles where id = new.user_id);
begin
  if tg_op = 'INSERT' then
    insert into activity (body) values (who || case when new.market = 'acca' then ' placed an accumulator' else ' placed a bet' end);
  elsif new.status = 'won' and old.status <> 'won' then
    insert into activity (body) values (concat(who, ' won ', new.paid, ' coins'));
  end if;
  return new;
end $$;
drop trigger if exists feed_bet on bets;
create trigger feed_bet after insert or update of status on bets for each row execute function feed_bet();

create or replace function feed_result() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'settled' and (old.status, old.score_a, old.score_b) is distinct from (new.status, new.score_a, new.score_b) then
    insert into activity (body) select concat('Full time: ', x.name, ' ', new.score_a, '-', new.score_b, ' ', y.name)
    from players x, players y where x.id = new.a and y.id = new.b;
  end if;
  return new;
end $$;
drop trigger if exists feed_result on matches;
create trigger feed_result after update on matches for each row execute function feed_result();

create or replace function admin_announce(p_id int, p_body text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_id is null and coalesce(trim(p_body),'') = '' then raise exception 'Write a message'; end if;
  perform need_admin(concat('Announcement ', coalesce(p_body, p_id::text), ', showing=', p_active));
  if p_id is null then insert into announcements (body) values (trim(p_body));
  else update announcements set active = p_active where id = p_id; end if;
end $$;
revoke execute on function keep_prev_odds(), feed_bet(), feed_result(), admin_announce(int,text,boolean) from public, anon, authenticated;
grant execute on function admin_announce(int,text,boolean) to authenticated;
do $$ begin alter publication supabase_realtime add table activity, announcements;
exception when duplicate_object then null; end $$;
commit;
