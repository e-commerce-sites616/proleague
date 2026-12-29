-- Ends in an "error" on purpose so nothing is saved. Success: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p1 int; p2 int; mid int;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true where id = boss;
  insert into players (name) values ('zz1') returning id into p1;
  insert into players (name) values ('zz2') returning id into p2;
  insert into matches (a, b, play_by) values (p1, p2, current_date + 2) returning id into mid;
  perform recalc();
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  perform place_bet(mid, 'a', 100);
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);

  perform resolve_match(mid, 2, 0);
  assert (select profit from leaderboard(true) where name = 'zz_user') = 150, 'win profit';
  perform resolve_match(mid, 0, 2);
  assert (select profit from leaderboard(false) where name = 'zz_user') = -100, 'corrected';
  update bets set settled_at = now() - interval '8 days' where user_id = u;
  assert not exists (select 1 from leaderboard(true) where name = 'zz_user'), 'old bet not this week';
  assert exists (select 1 from leaderboard(false) where name = 'zz_user'), 'still all time';
  perform resolve_match(mid, null, null);
  assert not exists (select 1 from leaderboard(false) where name = 'zz_user'), 'void not counted';
  assert not has_function_privilege('anon', 'leaderboard(boolean)', 'execute'), 'signed-in only';
  raise exception 'ALL TESTS PASSED';
end $$;
