alter table bets drop constraint if exists bets_status_check;
alter table bets add constraint bets_status_check check(status in('pending','won','lost','void','cancelled'));
alter table bet_slips drop constraint if exists bet_slips_status_check;
alter table bet_slips add constraint bet_slips_status_check check(status in('pending','won','lost','void','cancelled'));
