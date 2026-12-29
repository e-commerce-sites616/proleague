const db = supabase.createClient(CONFIG.url, CONFIG.key);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let view = 'open', betView = 'pending', reload, tab = 'matches', me, players = {}, matches = [], bets = [], open = [], claims = [], picks = [], S = {}, champOpen, more = new Set(), channel, news = [], feed = [];

function toast(msg) {
  $('#toast').textContent = msg; $('#toast').hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').hidden = true, 3000);
}
async function rpc(fn, args, ok) {
  const { error } = await db.rpc(fn, args);
  toast(error ? error.message : ok);
  await load();
  return !error;
}

async function load() {
  const { data: { session } } = await db.auth.getSession();
  $('#auth').hidden = !!session; $('#nav').hidden = !session;
  if (!session) { $('#list').innerHTML = ''; $('#bal').textContent = ''; $('#slip').hidden = true; return; }
  const res = await Promise.all([
    db.from('profiles').select().eq('id', session.user.id).single(),
    db.from('players').select(), db.from('matches').select().order('id'),
    db.from('bets').select('*, acca_legs(*)').eq('user_id', session.user.id).order('id', { ascending: false }),
    db.rpc('open_matches'),
    db.from('claims').select().eq('user_id', session.user.id).order('day', { ascending: false }).limit(4),
    db.from('settings').select(), db.rpc('champion_is_open'),
    db.from('announcements').select().eq('active', true).order('id', { ascending: false }),
    db.from('activity').select().order('id', { ascending: false }).limit(20)]);
  const failed = res.find(r => r.error);
  if (failed) { $('#list').innerHTML = `<p class="card">Could not load: ${esc(failed.error.message)}</p>`; return; }
  me = res[0].data;
  players = Object.fromEntries(res[1].data.map(p => [p.id, p]));
  matches = res[2].data; bets = res[3].data; open = res[4].data; claims = res[5].data;
  S = Object.fromEntries(res[6].data.map(s => [s.key, s.value])); champOpen = res[7].data; news = res[8].data; feed = res[9].data;
  celebrate();
  channel ||= db.channel('live').on('postgres_changes', { event: '*', schema: 'public' }, () => { clearTimeout(reload); reload = setTimeout(load, 300); }).subscribe();
  render();
}

function team(id) {
  const p = players[id];
  const form = matches.filter(m => m.status === 'settled' && (m.a === id || m.b === id)).slice(-5)
    .map(m => m.score_a === m.score_b ? 'D' : (m.a === id) === (m.score_a > m.score_b) ? 'W' : 'L')
    .map(r => `<i class="dot ${r}">${r}</i>`).join('');
  return `<div><span class="badge" style="--h:${[...(p.club || p.name)].reduce((t, c) => t * 31 + c.charCodeAt(0), 0) % 360}">${esc(p.name.slice(0, 2))}</span><b>${esc(p.name)}</b><br><small>${esc(p.club)} ${form}</small></div>`;
}
const label = (m, k) => k === 'd' ? 'Draw' : players[k === 'a' ? m.a : m.b].name;

const num = v => Number(v).toFixed(2);
function price(l) {
  if (l.market === 'champion') return +S.odds_champion;
  if (l.market === 'winner') return +matches.find(m => m.id === l.m)['odds_' + l.pick];
  return +S[{ goals: 'odds_' + l.pick, btts: 'odds_btts_' + l.pick, score: 'odds_score' }[l.market]];
}
function selection(l) {
  if (l.market === 'champion') return `${players[l.pick]?.name} to win the tournament`;
  const m = matches.find(x => x.id === (l.m ?? l.match_id));
  const what = { winner: () => label(m, l.pick), goals: () => l.pick + ' 2.5 goals', btts: () => 'both score: ' + l.pick, score: () => 'exact score ' + l.pick }[l.market]();
  return `${what} (${players[m.a].name} v ${players[m.b].name})`;
}
const describe = b => b.market === 'acca' ? b.acca_legs.map(selection).join(' + ') : selection(b);

function arrow(l) {
  if (l.market !== 'winner') return '';
  const m = matches.find(x => x.id === l.m), was = +m['prev_' + l.pick], now = +m['odds_' + l.pick];
  return !was || was === now ? '' : now > was ? '<b class="up" title="Odds went up">▲</b>' : '<b class="down" title="Odds went down">▼</b>';
}
function banner() {
  const list = more.has(-1) ? feed : feed.slice(0, 1);
  return news.map(n => `<article class="card news">📣 ${esc(n.body)}</article>`).join('') +
    `<article class="card"><b>Live activity</b> <button data-more="-1">${more.has(-1) ? 'Less' : 'More'}</button><br>
    ${list.map(a => `<small>${esc(a.body)}</small>`).join('<br>') || '<small>Nothing yet. Place the first bet.</small>'}</article>`;
}
function burst(icons, count) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    s.className = 'fly'; s.textContent = icons[i % icons.length];
    s.style.left = (count === 1 ? 46 : Math.random() * 92) + '%'; s.style.animationDelay = Math.random() * count / 60 + 's';
    document.body.append(s); setTimeout(() => s.remove(), 2200);
  }
}
function celebrate() {
  const won = bets.filter(b => b.status === 'won');
  try {
    const key = 'seen-wins-' + me.id, seen = JSON.parse(localStorage.getItem(key));
    const fresh = seen ? won.filter(b => !seen.includes(b.id)) : [];
    localStorage.setItem(key, JSON.stringify(won.map(b => b.id)));
    if (fresh.length) { toast(`You won ${fresh.reduce((t, b) => t + b.paid, 0)} coins`); burst(['🪙', '🏆', '✨'], 24); }
  } catch { /* storage unavailable: skip the animation */ }
}

function option(l, text, can) {
  const on = picks.some(p => p.m === l.m && p.market === l.market && p.pick === l.pick);
  return `<button data-m="${l.m ?? ''}" data-mk="${l.market}" data-k="${l.pick}" class="${on ? 'on' : ''}" ${can ? '' : 'disabled'}>
    <small>${esc(text)}</small> <span class="num">${l.market === 'score' ? num(S.odds_score) : num(price(l))}</span>${arrow(l)}</button>`;
}

function card(m) {
  const own = me.player_id === m.a || me.player_id === m.b;
  const has = market => bets.some(b => b.match_id === m.id && b.market === market && b.status === 'pending');
  const live = open.includes(m.id) && !own && !me.suspended;
  const opt = (market, k, text) => option({ m: m.id, market, pick: k }, text, live && !has(market));
  const score = picks.find(p => p.m === m.id && p.market === 'score')?.pick;
  const note = m.status === 'settled' ? 'Full time' : m.status === 'void' ? 'Void' : own ? 'Your match' :
    open.includes(m.id) ? 'Play by ' + m.play_by : 'Closed';
  const extra = !more.has(m.id) ? '' : `<div class="odds two">${opt('goals', 'over', 'Over 2.5')}${opt('goals', 'under', 'Under 2.5')}
    ${opt('btts', 'yes', 'Both score')}${opt('btts', 'no', 'Not both')}</div>
    <p><button data-score-pick="${m.id}" ${live && !has('score') ? '' : 'disabled'} class="${score ? 'on' : ''}">Exact score ${score ?? ''} <span class="num">${num(S.odds_score)}</span></button></p>`;
  const admin = !me.is_admin ? '' : `<p>
    ${['open', 'locked'].includes(m.status) ? `<button data-lock="${m.id}">${m.status === 'open' ? 'Lock' : 'Open'}</button>` : ''}
    <button data-score="${m.id}">${m.status === 'settled' ? 'Correct score' : 'Enter score'}</button>
    <button data-void="${m.id}">Void</button></p>`;
  return `<article class="card"><div class="teams">${team(m.a)}
    <span class="num">${m.status === 'settled' ? `${m.score_a} - ${m.score_b}` : 'v'}</span>${team(m.b)}</div>
    <div class="odds">${opt('winner', 'a', '1')}${opt('winner', 'd', 'Draw')}${opt('winner', 'b', '2')}</div>${extra}
    <small>${note}</small> <button data-more="${m.id}">${more.has(m.id) ? 'Fewer' : 'More'} markets</button>${admin}</article>`;
}

function champion() {
  const can = champOpen && me.player_id == null && !me.suspended && !bets.some(b => b.market === 'champion' && b.status === 'pending');
  const list = !more.has(0) ? '' : `<div class="odds">${Object.values(players).map(p => option({ market: 'champion', pick: String(p.id) }, p.name, can)).join('')}</div>`;
  return `<article class="card"><button data-more="0">Tournament winner at ${num(S.odds_champion)}</button> <small>${champOpen ? '' : 'Closed'}</small>${list}</article>`;
}

function rewards() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
  const done = kind => claims.some(c => c.kind === kind && c.day === today);
  return `<article class="card rewards"><b>Rewards</b><p>
    <button data-claim="daily" ${done('daily') ? 'disabled' : ''}>${done('daily') ? 'Bonus claimed' : 'Claim daily bonus'}</button>
    <button data-claim="spin" ${done('spin') ? 'disabled' : ''}>${done('spin') ? 'Spin used' : 'Daily spin'}</button>
    <button data-promo>Promo code</button></p></article>`;
}

const seg = (key, current, items) => `<div class="seg">${items.map(([v, t]) => `<button data-${key}="${v}" class="${v === current ? 'on' : ''}">${t}</button>`).join('')}</div>`;

function history() {
  const pending = bets.filter(b => b.status === 'pending');
  const shown = bets.filter(b => (b.status === 'pending') === (betView === 'pending'));
  return `<div class="stats"><div class="card">Coins at stake<span class="num">${pending.reduce((t, b) => t + b.stake, 0).toLocaleString()}</span></div>
    <div class="card">Could return<span class="num">${pending.reduce((t, b) => t + Math.floor(b.stake * b.odds), 0).toLocaleString()}</span></div></div>`
    + seg('bets', betView, [['pending', 'Running'], ['done', 'Finished']])
    + (shown.map(b => `<article class="card bet ${b.status}"><b>${b.market === 'acca' ? 'Accumulator: ' : ''}${esc(describe(b))}</b><br>
      <small>${b.stake} coins at ${num(b.odds)}, ${b.status}. ${b.status === 'pending' ? `Returns ${Math.floor(b.stake * b.odds)}.` : ''}</small>
      ${b.status === 'pending' ? `<p><button data-cancel="${b.id}">Cancel and refund</button></p>` : ''}</article>`).join('')
      || `<p class="card">${betView === 'pending' ? 'No running bets. Pick odds on the Matches tab.' : 'No finished bets yet.'}</p>`);
}

function fixtures() {
  const done = m => m.status === 'settled' || m.status === 'void';
  const shown = matches.filter(m => view === 'all' || done(m) === (view === 'done'));
  if (view === 'done') shown.reverse();
  return banner() + (view === 'open' ? rewards() + champion() : '')
    + seg('view', view, [['open', 'Upcoming'], ['done', 'Results'], ['all', 'All']])
    + (shown.map(card).join('') || '<p class="card">No matches here yet.</p>');
}

function render() {
  $('#bal').textContent = me.coins.toLocaleString() + ' coins';
  picks = picks.filter(l => !me.suspended && (l.market === 'champion' ? champOpen : open.includes(l.m)));
  if (document.activeElement?.id !== 'stake' || !picks.length) slip();
  $('[data-tab=admin]').hidden = !me.is_admin;
  if (tab === 'admin') return renderAdmin();
  if (['table', 'leaders', 'profile'].includes(tab)) return renderStats();
  $('#list').innerHTML = tab === 'bets' ? history() : fixtures();
}

function slip() {
  $('#slip').hidden = !picks.length;
  if (!picks.length) return;
  const odds = picks.reduce((t, l) => t * price(l), 1), stake = $('#stake')?.value ?? 100;
  $('#slip').innerHTML = `<div class="leg"><b>${picks.length > 1 ? `Accumulator, ${picks.length} picks` : 'Single bet'}</b><span class="num">${num(odds)}</span></div>
    ${picks.map((l, i) => `<div class="leg"><small>${esc(selection(l))}</small><button data-drop="${i}" aria-label="Remove selection">✕</button></div>`).join('')}
    <input id="stake" type="number" inputmode="numeric" min="${+S.min_stake}" step="1" value="${esc(stake)}" aria-label="Stake">
    <div class="row">${[100, 500, 1000].map(v => `<button data-stake="${v}">${v}</button>`).join('')}<button data-stake="max">Max</button></div>
    <div class="leg">Possible return <span id="ret" class="num"></span></div>
    <button class="go" data-place>Place bet</button> <button data-close>Clear slip</button>`;
  const update = () => {
    const v = Number($('#stake').value), ok = Number.isInteger(v) && v >= +S.min_stake && v <= Math.min(+S.max_stake, me.coins);
    $('#ret').textContent = Math.floor(Math.floor(v) * odds + 1e-7).toLocaleString() + ' coins';
    $('[data-place]').disabled = !ok;
    $('[data-place]').textContent = ok ? 'Place bet' : v > me.coins ? 'Not enough coins' : `Stake ${+S.min_stake} to ${+S.max_stake}`;
  };
  $('#stake').oninput = update; update();
}
const closeSlip = () => { picks = []; $('#slip').hidden = true; render(); };

// In-app replacement for prompt() and confirm(). Pass null as value for a yes/no question.
function ask(title, value = '') {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><p><b>${esc(title)}</b></p>${value === null ? '' : `<input value="${esc(value)}" aria-label="${esc(title)}">`}
    <div class="row"><button value="ok" class="go">Confirm</button><button value="" formnovalidate>Cancel</button></div></form>`;
  d.returnValue = ''; d.showModal();
  return new Promise(res => d.onclose = () => res(d.returnValue ? d.querySelector('input')?.value ?? '' : null));
}
function choose(l) {
  const same = picks.find(p => p.m === l.m && p.market === l.market && p.pick === l.pick);
  const rest = picks.filter(p => p.m !== l.m && p.market !== 'champion');
  if (same) picks = picks.filter(p => p !== same);
  else if (l.market === 'champion') picks = [l];
  else if (rest.length === 5) return toast('Five selections at most');
  else picks = [...rest, l];
  render(); slip();
}

document.addEventListener('click', async e => {
  const el = e.target.closest('button'); if (!el) return;
  const d = el.dataset;
  if (d.view) { view = d.view; render(); }
  else if (d.bets) { betView = d.bets; render(); }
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
  else if (d.claim || 'promo' in d) {
    const code = d.claim ? null : await ask('Promo code');
    if (!d.claim && !code) return;
    el.disabled = true;
    const { data, error } = d.claim ? await db.rpc('claim', { p_kind: d.claim }) : await db.rpc('redeem', { p_code: code });
    toast(error ? error.message : `You got ${data} coins`);
    el.disabled = false;
    await load();
  }
  else if ('close' in d) closeSlip();
  else if ('place' in d) {
    const stake = Number($('#stake').value);
    if (!Number.isInteger(stake)) return toast('Stake must be a whole number');
    el.disabled = true;
    if (await rpc('place', { p_legs: picks, p_stake: stake }, 'Bet placed')) { closeSlip(); burst(['🎟️'], 1); }
    else el.disabled = false;
  }
  else if (d.cancel) rpc('cancel_bet', { p_bet: +d.cancel }, 'Bet cancelled');
  else if (d.lock) rpc('lock_match', { p_match: +d.lock, p_locked: el.textContent === 'Lock' }, 'Updated');
  else if (d.score) {
    const s = (await ask('Final score, e.g. 2-1'))?.match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
    if (s) rpc('resolve_match', { p_match: +d.score, p_a: +s[1], p_b: +s[2] }, 'Match settled');
  }
  else if (d.void && await ask('Void this match and refund all bets?', null) !== null)
    rpc('resolve_match', { p_match: +d.void, p_a: null, p_b: null }, 'Match voided');
});

$('#auth').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('#user').value.trim(), password = $('#pass').value;
  const email = name.toLowerCase() + '@example.com';
  const { error } = e.submitter?.value === 'up'
    ? await db.auth.signUp({ email, password, options: { data: { username: name } } })
    : await db.auth.signInWithPassword({ email, password });
  if (error) return toast(error.message);
  load();
});

$('#list').innerHTML = '<div class="card skel"></div>'.repeat(3);
load();
