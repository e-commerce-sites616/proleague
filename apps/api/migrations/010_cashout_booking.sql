alter table bets add column if not exists cashed_out bigint;
alter table bet_slips add column if not exists cashed_out bigint;
create table if not exists booking_codes(code text primary key,selections jsonb not null,created_at timestamptz not null default now());
