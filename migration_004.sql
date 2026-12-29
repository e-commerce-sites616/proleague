-- Run after 003. Keeps all data; safe to run again.
begin;
insert into settings values ('daily_base',100),('daily_step',20),('daily_max',200),
  ('spin_min',10),('spin_max',200),('streak_bonus',150) on conflict do nothing;
create table if not exists claims (user_id uuid references profiles on delete cascade, kind text,
  day date, streak int not null default 1, amount int not null, primary key (user_id, kind, day));
create table if not exists promo_codes (code text primary key, amount int not null check (amount > 0),
  active boolean not null default true);
create table if not exists promo_uses (code text references promo_codes,
  user_id uuid references profiles on delete cascade, primary key (code, user_id));
create table if not exists streak_awards (user_id uuid references profiles on delete cascade,
  n int, amount int not null, primary key (user_id, n));
alter table claims enable row level security;
alter table promo_codes enable row level security;
alter table promo_uses enable row level security;
alter table streak_awards enable row level security;
drop policy if exists read on claims;
drop policy if exists read on promo_codes;
create policy read on claims for select to authenticated using (user_id = auth.uid());
create policy read on promo_codes for select to authenticated using (is_admin());
revoke insert, update, delete, truncate on claims, promo_codes, promo_uses, streak_awards from anon, authenticated;
grant select on claims, promo_codes to authenticated;

-- daily bonus and spin, one of each per Lagos day
create or replace function claim(p_kind text) returns int
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Africa/Lagos')::date; n int := 1; amt int;
begin
  if not exists (select 1 from profiles where id = auth.uid() and not suspended)
    then raise exception 'You cannot claim rewards'; end if;
  if p_kind = 'daily' then
    n := coalesce((select streak from claims where user_id = auth.uid() and kind = 'daily' and day = today - 1), 0) + 1;
    amt := least(cfg('daily_base') + cfg('daily_step') * (n - 1), cfg('daily_max'));
  elsif p_kind = 'spin' then
    amt := least(cfg('spin_min'), cfg('spin_max')) + floor(random() * (abs(cfg('spin_max') - cfg('spin_min')) + 1));
  else raise exception 'Unknown reward';
  end if;
  insert into claims values (auth.uid(), p_kind, today, n, amt) on conflict do nothing;
  if not found then raise exception 'Already claimed today. Come back tomorrow.'; end if;
  perform move_coins(auth.uid(), amt, p_kind);
  return amt;
end $$;

create or replace function redeem(p_code text) returns int
language plpgsql security definer set search_path = public as $$
declare c promo_codes;
begin
  if not exists (select 1 from profiles where id = auth.uid() and not suspended)
    then raise exception 'You cannot claim rewards'; end if;
  select * into c from promo_codes where code = upper(trim(p_code)) and active;
  if c.code is null then raise exception 'That code is not valid'; end if;
  insert into promo_uses values (c.code, auth.uid()) on conflict do nothing;
  if not found then raise exception 'You already used that code'; end if;
  perform move_coins(auth.uid(), c.amount, 'promo');
  return c.amount;
end $$;

create or replace function admin_promo(p_code text, p_amount int, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_code),'') = '' or coalesce(p_amount,0) <= 0 then raise exception 'Enter a code and an amount'; end if;
  perform need_admin(concat('Promo ', upper(trim(p_code)), ': ', p_amount, ' coins, active=', p_active));
  insert into promo_codes values (upper(trim(p_code)), p_amount, p_active)
  on conflict (code) do update set amount = excluded.amount, active = excluded.active;
end $$;

-- Every 3 wins in a row earns a bonus. Recounted after any result change, so never paid twice.
create or replace function sync_streak() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; run int := 0; g int := 0; delta int; bal int;
begin
  select coins into bal from profiles where id = new.user_id for update;
  for r in select status from bets where user_id = new.user_id and status in ('won','lost') order by settled_at, id loop
    run := case when r.status = 'won' then run + 1 else 0 end;
    if run = 3 then g := g + 1; run := 0; end if;
  end loop;
  insert into streak_awards select new.user_id, i, cfg('streak_bonus') from generate_series(1, g) i on conflict do nothing;
  delta := coalesce((select sum(amount) from streak_awards where user_id = new.user_id and n <= g), 0)
    - coalesce((select sum(amount) from ledger where user_id = new.user_id and reason = 'streak'), 0);
  delta := greatest(delta, -bal);
  if delta <> 0 then perform move_coins(new.user_id, delta, 'streak'); end if;
  return new;
end $$;
drop trigger if exists bet_streak on bets;
create trigger bet_streak after update of status on bets for each row execute function sync_streak();

revoke execute on function claim(text), redeem(text), admin_promo(text,int,boolean), sync_streak() from public, anon, authenticated;
grant execute on function claim(text), redeem(text), admin_promo(text,int,boolean) to authenticated;
commit;
