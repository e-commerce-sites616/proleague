create table if not exists champion_market(team_id uuid primary key references teams on delete cascade,odds numeric(8,2) not null check(odds>1));
create table if not exists champion_bets(id uuid primary key default gen_random_uuid(),account_id uuid not null references accounts on delete cascade,team_id uuid not null references teams,stake bigint not null check(stake>0),odds numeric(8,2) not null,status text not null default 'pending' check(status in('pending','won','lost')),placed_at timestamptz not null default now());
create or replace function settle_champion(winner text) returns void language plpgsql as $$
declare w uuid; b champion_bets;
begin
 select id into w from teams where slug=winner;
 if w is null then raise exception 'No team with slug %',winner; end if;
 for b in select * from champion_bets where status='pending' for update loop
  update champion_bets set status=case when b.team_id=w then 'won' else 'lost' end where id=b.id;
  if b.team_id=w then
   update accounts set play_balance=play_balance+floor(b.stake*b.odds) where id=b.account_id;
   insert into balance_ledger(account_id,amount,reason) values(b.account_id,floor(b.stake*b.odds),'champion_payout');
  end if;
 end loop;
 delete from champion_market;
end $$;
