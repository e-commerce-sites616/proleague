-- Ends in an "error" on purpose so nothing is saved. Success: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p int[]; m int[]; x int; i int; ok boolean; before int;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true where id = boss;
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  perform admin_promo('zztest', 50, true);
  for i in 1..6 loop insert into players (name) values ('zz' || i) returning id into x; p := p || x; end loop;
  for i in 1..3 loop insert into matches (a, b, play_by) values (p[2*i-1], p[2*i], current_date + 2) returning id into x; m := m || x; end loop;
  perform recalc();

  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  assert claim('daily') = 100, 'first day';
  ok := false; begin perform claim('daily'); exception when others then ok := true; end; assert ok, 'daily once';
  update claims set day = day - 1 where user_id = u;
  assert claim('daily') = 120, 'second day';
  delete from claims where user_id = u and streak = 1;
  update claims set day = day - 1, streak = 20 where user_id = u;
  assert claim('daily') = 200, 'capped';
  x := claim('spin'); assert x between 10 and 200, 'spin range';
  ok := false; begin perform claim('spin'); exception when others then ok := true; end; assert ok, 'spin once';
  assert redeem(' ZZtest ') = 50, 'promo';
  ok := false; begin perform redeem('zztest'); exception when others then ok := true; end; assert ok, 'promo once';
  ok := false; begin perform admin_promo('free', 999, true); exception when others then ok := true; end; assert ok, 'admin only';
  for i in 1..3 loop perform place_bet(m[i], 'a', 10); end loop;

  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  for i in 1..3 loop perform resolve_match(m[i], 1, 0); end loop;
  assert (select sum(amount) from ledger where user_id = u and reason = 'streak') = 150, 'streak paid';
  perform resolve_match(m[2], 0, 1);
  assert (select sum(amount) from ledger where user_id = u and reason = 'streak') = 0, 'streak taken back';
  perform resolve_match(m[2], 1, 0);
  assert (select sum(amount) from ledger where user_id = u and reason = 'streak') <= 150, 'not paid twice';
  assert (select coins = (select sum(amount) from ledger where user_id = u) from profiles where id = u), 'ledger';
  raise exception 'ALL TESTS PASSED';
end $$;
