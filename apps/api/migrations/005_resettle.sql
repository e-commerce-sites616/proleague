-- Corrected scores can leave a player owing coins. New bets are still refused while balance < stake.
alter table accounts drop constraint if exists accounts_play_balance_check;
