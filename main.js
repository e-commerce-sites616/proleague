document.addEventListener('click', async e => {
  const el = e.target.closest('button'); if (!el) return;
  const d = el.dataset;
  if (d.view) { view = d.view; render(); }
  else if (d.bets) { betView = d.bets; render(); }
  else if ('min' in d) $('#slip').classList.toggle('min');
  else if (d.manage) manageMatch(+d.manage);
  else if (d.share) await shareBet(+d.share);
  else if (d.q) {
    const v = await ask(`${players[d.pick].name} to go through at ${num(d.odds)}. Your stake?`, '100', 'number');
    if (v !== null) rpc('place_qualify', { p_tie: +d.q, p_pick: +d.pick, p_stake: Math.floor(+v), p_odds: +d.odds }, 'Bet placed');
  }
  else if (d.mode) {
    const up = d.mode === 'up';
    $('#auth').dataset.mode = d.mode; $('#err').textContent = '';
    $('#enter').textContent = up ? 'Create account' : 'Sign in';
    $('#pass').autocomplete = up ? 'new-password' : 'current-password';
    document.querySelectorAll('button[data-mode]').forEach(b => b.classList.toggle('on', b === el));
  }
  else if ('peek' in d) {
    const show = $('#pass').type === 'password';
    $('#pass').type = $('#pass2').type = show ? 'text' : 'password';
    el.textContent = show ? 'Hide' : 'Show'; el.setAttribute('aria-pressed', show);
  }
  else if (d.drop) { picks.splice(+d.drop, 1); render(); }
  else if (d.stake) { $('#stake').value = d.stake === 'max' ? Math.min(me.coins, +S.max_stake) : d.stake; $('#stake').oninput(); }
  else if (d.tab === 'out') { await db.auth.signOut(); location.reload(); }
  else if (d.tab) {
    tab = d.tab;
    document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b === el));
    render(); scrollTo(0, 0);
  }
  else if (d.mk) choose({ m: d.m ? +d.m : undefined, market: d.mk, pick: d.k });
  else if (d.more) { more.has(+d.more) ? more.delete(+d.more) : more.add(+d.more); render(); }
  else if (d.scorePick) {
    const s = (await ask('Exact score, e.g. 2-1'))?.match(/^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/);
    if (s) choose({ m: +d.scorePick, market: 'score', pick: `${+s[1]}-${+s[2]}` });
  }
  else if ('rewards' in d) { rewardsOpen = !rewardsOpen; render(); }
  else if (d.claim || 'promo' in d) await claimReward(el, d.claim);
  else if ('close' in d) closeSlip();
  else if ('place' in d) {
    const stake = Number($('#stake').value);
    if (!Number.isInteger(stake)) return toast('Stake must be a whole number');
    if (stake > me.coins / 2 && await ask(`Stake ${stake} coins? That is over half your balance.`, null) === null) return;
    el.disabled = true;
    if (await rpc('place', { p_legs: picks, p_stake: stake }, 'Bet placed')) { closeSlip(); burst(['🎟️'], 1); }
    else el.disabled = false;
  }
  else if (d.cancel) rpc('cancel_bet', { p_bet: +d.cancel }, 'Bet cancelled');
});

$('#auth').addEventListener('submit', async e => {
  e.preventDefault();
  const up = e.target.dataset.mode === 'up', name = $('#user').value.trim(), password = $('#pass').value, btn = $('#enter');
  const fail = msg => $('#err').textContent = msg;
  if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return fail('Usernames are 3 to 20 letters, numbers or _.');
  if (password.length < 6) return fail('Passwords need at least 6 characters.');
  if (up && password !== $('#pass2').value) return fail('The two passwords do not match.');
  fail(''); btn.disabled = true; btn.textContent = up ? 'Creating account…' : 'Signing in…';
  const email = name.toLowerCase() + '@example.com';
  const { error } = up
    ? await db.auth.signUp({ email, password, options: { data: { username: name } } })
    : await db.auth.signInWithPassword({ email, password });
  btn.disabled = false; btn.textContent = up ? 'Create account' : 'Sign in';
  if (error) return fail({ 'Invalid login credentials': 'Wrong username or password. Ask an admin if you forgot it.', 'User already registered': 'That username is taken. Try another.' }[error.message] ?? error.message);
  e.target.reset();
  load();
});

$('#list').innerHTML = '<div class="card skel"></div>'.repeat(3);
load();
// close betting on screen when kick-off passes
setInterval(() => { if (me && tab === 'matches' && !document.hidden && !$('#dlg').open) load(); }, 60000);
