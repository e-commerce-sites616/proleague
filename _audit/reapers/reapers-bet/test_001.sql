-- Run after migration_001.sql. It ALWAYS ends in an "error" so that nothing is saved.
-- Success looks like: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid();
  p1 int; p2 int; mid int; k text;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true where id = boss;
  insert into players (name) values ('zz1') returning id into p1;
  insert into players (name) values ('zz2') returning id into p2;
  insert into matches (a, b, play_by) values (p1, p2, current_date + 2) returning id into mid;
  perform recalc();

  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform place_bet(mid, 'a', 100);   -- 900 left, odds 2.50
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true);
  perform set_config('request.jwt.claim.sub', boss::text, true);

  perform resolve_match(mid, null, null);
  assert (select coins from profiles where id = u) = 1000, 'void refund';
  perform move_coins(u, -1000, 'test spend');

  perform resolve_match(mid, 1, 0);   -- won 250, but 100 was already refunded
  assert (select coins from profiles where id = u) = 150, 'void then win';
  perform resolve_match(mid, 1, 0);
  assert (select coins from profiles where id = u) = 150, 'settling twice';

  perform move_coins(u, -90, 'test spend');   -- 60 left
  perform resolve_match(mid, 0, 1);   -- partial take-back
  assert (select coins from profiles where id = u) = 0, 'partial reversal';
  perform resolve_match(mid, 1, 0);   -- only the 60 taken comes back
  assert (select coins from profiles where id = u) = 60, 'no double pay';

  assert not exists (select 1 from profiles p where id in (u, boss) and coins <>
    (select coalesce(sum(amount),0) from ledger where user_id = p.id)), 'ledger matches';
  assert has_table_privilege('authenticated','profiles','select'), 'read access';
  assert not has_table_privilege('authenticated','profiles','update'), 'no direct edits';
  raise exception 'ALL TESTS PASSED';
end $$;
