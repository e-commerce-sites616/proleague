-- Ends in an "error" on purpose so nothing is saved. Success: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p int[]; m int[]; x int; i int; ok boolean; legs jsonb;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true where id = boss;
  update settings set value = 1 where key = 'champion_open';
  update settings set value = 0 where key in ('champion','streak_bonus');
  for i in 1..6 loop insert into players (name) values ('zz' || i) returning id into x; p := p || x; end loop;
  for i in 1..3 loop insert into matches (a, b, play_by) values (p[2*i-1], p[2*i], current_date + 2) returning id into x; m := m || x; end loop;
  perform recalc();
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  perform place(jsonb_build_array(jsonb_build_object('m', m[1], 'market','goals','pick','over')), 100);
  perform place(jsonb_build_array(jsonb_build_object('m', m[1], 'market','score','pick','2-1')), 10);
  legs := jsonb_build_array(jsonb_build_object('m', m[1],'market','btts','pick','yes'), jsonb_build_object('m', m[2],'market','winner','pick','a'));
  perform place(legs, 100);   -- 1.70 x 2.50
  perform place(jsonb_build_array(jsonb_build_object('market','champion','pick',p[1]::text)), 10);
  ok := false; begin perform place(jsonb_build_array(jsonb_build_object('m', m[1], 'market','goals','pick','under')), 10); exception when others then ok := true; end;
  assert ok, 'duplicate market';
  ok := false; begin perform place(jsonb_build_array(legs->0, legs->0), 10); exception when others then ok := true; end;
  assert ok, 'one pick per match';
  assert (select coins from profiles where id = u) = 780, 'stakes';

  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  perform resolve_match(m[1], 2, 1);      -- over +180, score +80
  assert (select coins from profiles where id = u) = 1040, 'goals and score';
  perform resolve_match(m[2], null, null);  -- void leg: 100 x 1.70
  assert (select coins from profiles where id = u) = 1210, 'acca void leg';
  perform resolve_match(m[2], 0, 1);
  assert (select coins from profiles where id = u) = 1040, 'acca corrected to lost';
  perform set_champion(p[1]);
  assert (select coins from profiles where id = u) = 1120, 'champion';
  perform set_champion(p[1]);
  assert (select coins from profiles where id = u) = 1120, 'paid once';
  assert (select coins = (select sum(amount) from ledger where user_id = u) from profiles where id = u), 'ledger';
  assert not has_function_privilege('authenticated', 'settle_bet(bigint)', 'execute'), 'hidden';
  raise exception 'ALL TESTS PASSED';
end $$;
