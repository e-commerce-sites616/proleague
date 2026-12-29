-- Run after migration_011.sql. Ends in an "error" on purpose so nothing is saved. Success: ALL TESTS PASSED
do $$
declare boss uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p int[]; x int; i int; ok boolean;
  m1 int; m2 int; leg int; today date := (now() at time zone 'Africa/Lagos')::date + 3;
begin
  insert into auth.users (id, email) values (boss, 'zz_boss@example.com'), (u, 'zz_user@example.com');
  update profiles set is_admin = true, approved = true where id = boss;
  update profiles set approved = true where id = u;
  -- start from an empty bracket (rolled back at the end)
  delete from acca_legs; delete from bets; update ledger set match_id = null; delete from matches;
  update settings set value = 0 where key in ('champion', 'streak_bonus');
  update settings set value = 1 where key = 'champion_open';
  for i in 1..9 loop insert into players (name) values ('zz' || i) returning id into x; p := p || x; end loop;

  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform admin_set_tie(1, 1, p[1], p[2], today, today + 1);
  perform admin_set_tie(1, 2, p[3], p[4], today, today + 1);
  select id into m1 from matches where round = 1 and slot = 1 and first_leg is null;
  select id into m2 from matches where round = 1 and slot = 2 and first_leg is null;
  select id into leg from matches where first_leg = m1;
  assert leg is not null, 'second leg made';
  ok := false; begin perform admin_set_tie(1, 3, p[1], p[5], today, null); exception when others then ok := true; end;
  assert ok, 'one match per round';

  -- delete a match people have staked on
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform place_bet(m1, 'a', 100);
  perform place(jsonb_build_array(jsonb_build_object('m', m1, 'market', 'goals', 'pick', 'over'),
    jsonb_build_object('m', m2, 'market', 'winner', 'pick', 'a')), 100);
  perform place_qualify(m1, p[1], 100, (select odds_a from qualify_offers() where tie = m1));
  assert (select coins from profiles where id = u) = 700, 'stakes';
  ok := false; begin perform admin_remove_match(m1); exception when others then ok := true; end;
  assert ok, 'admins only';
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform admin_remove_match(m1);
  assert (select bool_and(removed) from matches where id in (m1, leg)), 'both legs gone';
  assert (select coins from profiles where id = u) = 900, 'single and qualify refunded, accumulator still running';
  assert (select count(*) from bets where user_id = u and note = 'Match deleted') = 2, 'noted';
  perform admin_set_tie(1, 1, p[1], p[2], today, today + 1);   -- position can be reused
  perform resolve_match(m2, 1, 0);
  assert (select status from bets where user_id = u and market = 'acca') = 'won', 'deleted leg counts 1.00';
  ok := false; begin perform resolve_match(m1, 1, 0); exception when others then ok := true; end;
  assert ok, 'deleted match cannot be scored';
  assert (select coins = (select sum(amount) from ledger where user_id = u) from profiles where id = u), 'ledger';

  -- disqualify with walkover
  select id into m1 from matches where round = 1 and slot = 1 and first_leg is null and not removed;
  x := (select coins from profiles where id = u);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform place_bet(m1, 'a', 100);
  perform place_qualify(m1, p[1], 100, (select odds_a from qualify_offers() where tie = m1));
  perform place(jsonb_build_array(jsonb_build_object('market', 'champion', 'pick', p[1]::text)), 100);
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform admin_disqualify(p[1], 'walkover');
  assert tie_winner(m1) = p[2], 'opponent through';
  assert (select coins from profiles where id = u) = x, 'all three refunded';
  perform set_champion(p[1]); perform set_champion(0);
  assert (select coins from profiles where id = u) = x, 'refunded bets stay refunded';
  perform set_config('request.jwt.claim.sub', u::text, true);
  ok := false; begin perform place(jsonb_build_array(jsonb_build_object('market', 'champion', 'pick', p[1]::text)), 10); exception when others then ok := true; end;
  assert ok, 'no champion bet on a disqualified player';

  -- replace a player, keeping the bracket position
  perform set_config('request.jwt.claim.sub', boss::text, true);
  perform admin_set_tie(1, 3, p[5], p[6], today, today + 1);
  perform admin_disqualify(p[5], 'replace', p[7]);
  assert (select (a, b) = (p[7], p[6]) from matches where round = 1 and slot = 3 and first_leg is null and not removed), 'replaced';
  perform admin_disqualify(p[6], 'remove');
  assert not exists (select 1 from matches where round = 1 and slot = 3 and not removed), 'emptied';
  perform admin_reinstate(p[6]);

  -- move and edit
  perform admin_move_tie(1, 2, 1);
  assert (select slot from matches where id = m2) = 1 and (select slot from matches where id = m1) = 2, 'swapped';
  perform admin_set_tie(2, 1, p[3], p[2], today + 2, today + 3);
  select id into x from matches where round = 2 and slot = 1 and first_leg is null and not removed;
  perform admin_set_tie(2, 1, p[3], p[2], today + 4, null);
  assert (select play_by = today + 4 from matches where id = x), 'date changed';
  assert not exists (select 1 from matches where first_leg = x and not removed), 'now single match';

  -- a drawn single match needs penalties
  perform resolve_match(x, 1, 1);
  assert tie_winner(x) is null, 'level';
  perform set_pens(x, p[2]);
  assert tie_winner(x) = p[2], 'penalties';
  perform resolve_match(x, 2, 2);
  assert tie_winner(x) is null, 'new score clears penalties';
  perform admin_set_advance(x, p[3]);
  assert tie_winner(x) = p[3], 'admin decision';

  -- deleting an already settled match takes winnings back and match rewards too
  perform admin_set_tie(1, 4, p[8], p[9], today, null);
  select id into x from matches where round = 1 and slot = 4 and not removed;
  update profiles set player_id = p[8] where id = boss;
  i := (select coins from profiles where id = boss);
  perform resolve_match(x, 3, 0);
  perform admin_remove_match(x);
  assert (select coins from profiles where id = boss) = i, 'reward reversed';

  assert not has_function_privilege('authenticated', 'put_tie(int,int,int,int,date,date)', 'execute'), 'helper hidden';
  assert not has_function_privilege('authenticated', 'refund_bet(bigint,text)', 'execute'), 'helper hidden';
  assert has_function_privilege('authenticated', 'admin_disqualify(int,text,int)', 'execute'), 'admin call';
  raise exception 'ALL TESTS PASSED';
end $$;
