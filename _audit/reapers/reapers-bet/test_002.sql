-- Ends in an "error" on purpose so nothing is saved. Success: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p1 int; mid int; ok boolean;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true where id = boss;

  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  ok := false;
  begin perform admin_coins(u, 500, 'cheat'); exception when others then ok := true; end;
  assert ok, 'normal user blocked';

  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  perform admin_player(null, 'zz1', ''); perform admin_player(null, 'zz2', '');
  select id into p1 from players where name = 'zz1';
  perform admin_fixture(null, 'zz1', 'zz2', current_date + 2);
  select id into mid from matches where a = p1;

  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  perform place_bet(mid, 'a', 100);
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);

  ok := false;
  begin perform admin_delete('match', mid); exception when others then ok := true; end;
  assert ok, 'match with bets kept';
  perform admin_odds(mid, 3, 4, 2);
  perform admin_setting('draw_chance', 0.25);
  assert (select odds_a from matches where id = mid) = 3, 'override stays';
  perform admin_odds(mid, null, null, null);
  assert (select (odds_a, odds_d) = (2.67, 4.00) from matches where id = mid), 'draw chance';
  perform admin_user(u, false, p1);
  assert (select coins from profiles where id = u) = 1000, 'own bet refunded on link';
  ok := false;
  begin perform admin_coins(u, -2000, 'too much'); exception when others then ok := true; end;
  assert ok, 'no negative balance';
  perform admin_coins(u, -200, 'test');
  assert (select coins = (select sum(amount) from ledger where user_id = u) from profiles where id = u), 'ledger';
  assert exists (select 1 from admin_log where admin_id = boss), 'logged';
  assert not has_function_privilege('authenticated', 'move_coins(uuid,int,text,int)', 'execute'), 'helper hidden';
  raise exception 'ALL TESTS PASSED';
end $$;
