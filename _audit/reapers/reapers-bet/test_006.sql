-- Acceptance checks. Ends in an "error" on purpose so nothing is saved. Success: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p1 int; p2 int; p3 int; m1 int; m2 int; m3 int; late int; ok boolean;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true where id = boss;
  insert into players (name) values ('zz1') returning id into p1;
  insert into players (name) values ('zz2') returning id into p2;
  insert into players (name) values ('zz3') returning id into p3;
  insert into matches (a, b, play_by) values (p1, p2, current_date + 2) returning id into m1;
  perform recalc();
  assert (select (odds_a, odds_d, odds_b) = (2.50, 5.00, 2.50) from matches where id = m1), '2 v 2';
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  perform resolve_match(m1, 1, 0);
  insert into matches (a, b, play_by) values (p1, p2, current_date + 2) returning id into m2;
  insert into matches (a, b, play_by) values (p3, p1, current_date - 1) returning id into late;
  perform recalc();
  assert (select (odds_a, odds_b) = (1.67, 5.00) from matches where id = m2), '3 v 1';
  assert (select (odds_a, odds_b) = (3.13, 2.08) from matches where id = late), '2 v 3';
  assert (select prev_a is null or prev_a <> odds_a from matches where id = m2), 'arrows';

  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  ok := false; begin perform place_bet(m2, 'a', 5000); exception when others then ok := true; end; assert ok, 'overspend';
  ok := false; begin perform place_bet(late, 'a', 10); exception when others then ok := true; end; assert ok, 'late';
  update profiles set player_id = p1 where id = u;
  ok := false; begin perform place_bet(m2, 'a', 10); exception when others then ok := true; end; assert ok, 'own match';
  update profiles set player_id = null where id = u;
  perform place_bet(m2, 'a', 100);
  ok := false; begin perform place_bet(m2, 'b', 10); exception when others then ok := true; end; assert ok, 'duplicate';
  ok := false; begin perform admin_announce(null, 'x', true); exception when others then ok := true; end; assert ok, 'admin only';

  insert into players (name) values ('zz4') returning id into p1;
  insert into players (name) values ('zz5') returning id into p2;
  insert into matches (a, b, play_by) values (p1, p2, current_date - 1) returning id into m3;
  perform recalc();
  ok := false; begin perform place_bet(m3, 'a', 10); exception when others then ok := true; end; assert ok, 'past date';
  update matches set play_by = current_date + 2, status = 'locked' where id = m3;
  ok := false; begin perform place_bet(m3, 'a', 10); exception when others then ok := true; end; assert ok, 'locked';
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  perform resolve_match(m2, 2, 0);
  assert (select coins from profiles where id = u) = 1067, '100 at 1.67 pays 167';
  perform admin_announce(null, 'hello', true);
  assert exists (select 1 from activity where body = 'zz_user won 167 coins'), 'feed';
  assert not has_table_privilege('authenticated', 'profiles', 'update'), 'no coin edits';
  raise exception 'ALL TESTS PASSED';
end $$;
