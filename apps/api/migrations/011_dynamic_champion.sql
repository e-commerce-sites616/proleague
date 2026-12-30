alter table champion_market add column if not exists probability numeric(12,10) not null default 0;
alter table champion_market add column if not exists eliminated boolean not null default false;
