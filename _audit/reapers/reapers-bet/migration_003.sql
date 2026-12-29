-- Run after 002. Keeps all data; safe to run again.
begin;
alter table bets add column if not exists settled_at timestamptz;
update bets set settled_at = created_at where status in ('won','lost') and settled_at is null;

create or replace function stamp_bet() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    new.settled_at := case when new.status in ('won','lost') then now() end;
  end if;
  return new;
end $$;
drop trigger if exists bet_stamp on bets;
create trigger bet_stamp before update of status on bets for each row execute function stamp_bet();

-- Only totals leave this function, never other users' individual bets
create or replace function leaderboard(p_week boolean)
returns table (name text, played bigint, won bigint, profit bigint)
language sql stable security definer set search_path = public as $$
  select p.display_name, count(*), count(*) filter (where b.status = 'won'),
    sum(case when b.status = 'won' then floor(b.stake * b.odds) - b.stake else -b.stake end)::bigint
  from bets b join profiles p on p.id = b.user_id
  where b.status in ('won','lost') and not p.suspended
    and (not p_week or b.settled_at >=
      date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')
  group by p.id order by 4 desc, 3 desc, 1 limit 50
$$;
revoke execute on function leaderboard(boolean), stamp_bet() from public, anon, authenticated;
grant execute on function leaderboard(boolean) to authenticated;
commit;
