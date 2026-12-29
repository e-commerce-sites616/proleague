let section = 'To do', search = '', filter = 'result', everyBet = [];
const btn = (act, text, id = '', cls = '') => `<button data-act="${act}" data-id="${esc(id)}" class="${cls}">${text}</button>`;
const box = (html, cls = '') => `<article class="card ${cls}">${html}</article>`;
const name = id => players[id]?.name ?? '';
const versus = m => `${name(m.a)} v ${name(m.b)}`;
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const today = () => lagosDay(0);
const when = m => m.kickoff
  ? new Date(m.kickoff).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : new Date(m.play_by + 'T12:00:00+01:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', no kick-off time';
const legName = m => roundName(m.round, true) + (m.first_leg ? ', leg 2' : matches.some(x => x.first_leg === m.id) ? ', leg 1' : '');
const unplayed = m => m.status === 'open' || m.status === 'locked';
const needsResult = m => unplayed(m) && closeTime(m) <= Date.now();
const options = (list, chosen, blank) => (blank ? `<option value="">${blank}</option>` : '')
  + list.map(p => `<option value="${p.id}" ${p.id === chosen ? 'selected' : ''}>${esc(p.name)}${p.disqualified ? ' (disqualified)' : ''}</option>`).join('');
const byName = () => Object.values(players).sort((a, b) => a.name.localeCompare(b.name));
const field = (label, input) => `<label>${label}${input}</label>`;

// Open bets that touch any of these matches
const betsOn = ids => everyBet.filter(b => b.status === 'pending' && (ids.includes(b.match_id) || b.acca_legs.some(l => ids.includes(l.match_id))));
const staked = list => list.length ? `${plural(list.length, 'open bet')}, ${list.reduce((t, b) => t + b.stake, 0).toLocaleString()} coins` : 'No open bets';
async function fetchBets() {
  const { data, error } = await db.from('bets').select('*, acca_legs(*)').order('id', { ascending: false });
  if (error) toast(error.message, true); else everyBet = data;
  return !error;
}

function matchRow(m) {
  const tie = ties().find(t => t.legs.some(x => x.id === m.id));
  const score = m.status === 'settled' ? `${m.score_a} - ${m.score_b}` : 'v';
  const main = tie?.level && m === tie.legs.at(-1) ? btn('pens', 'Enter penalties', m.id, 'go')
    : unplayed(m) ? btn('score', 'Enter score', m.id, needsResult(m) ? 'go' : '') : btn('score', m.status === 'void' ? 'Enter score' : 'Correct score', m.id);
  return box(`<small>${legName(m)}. ${when(m)}${m.status === 'locked' ? '. Betting locked' : m.status === 'void' ? '. Void' : ''}</small>
    <div class="fixture"><b>${esc(name(m.a))}</b><span class="num">${score}</span><b>${esc(name(m.b))}</b></div>
    <small>${staked(betsOn([m.id]))}</small>
    <div class="buttons">${main}${btn('manage', 'More', m.id)}${btn('delMatch', 'Delete', m.id, 'danger')}</div>`, 'item');
}

function todo(users) {
  const waiting = users.filter(u => u.approved === false), due = matches.filter(needsResult), level = ties().filter(t => t.level);
  const ready = nextRound(), noTime = matches.filter(m => unplayed(m) && !m.kickoff && !needsResult(m) && !m.first_leg);
  const group = (title, hint, html) => `<h3>${title}</h3><p class="hint">${hint}</p>${html}`;
  const pending = everyBet.filter(b => b.status === 'pending');
  return [
    due.length && group(`Results to enter (${due.length})`, 'Kick-off has passed.', due.map(matchRow).join('')),
    level.length && group(`Ties that ended level (${level.length})`, 'Pick who won on penalties.', level.map(t => matchRow(t.legs.at(-1))).join('')),
    ready.length && group(`${roundName(ready[0].r)} ready to create`, ready.map(t => `${esc(name(t.a))} v ${esc(name(t.b))}`).join(', '), btn('nextRound', 'Create these matches', '', 'go wide')),
    waiting.length && group(`New accounts (${waiting.length})`, 'They cannot bet until you approve them.',
      waiting.map(u => box(`<div class="row-item"><b>${esc(u.display_name)}</b><span class="buttons">${btn('approve', 'Approve', u.id, 'go')}${btn('suspend', u.suspended ? 'Suspended' : 'Suspend', u.id)}</span></div>`, 'item')).join('')),
    noTime.length && group(`No kick-off time (${noTime.length})`, 'Betting stays open until 11:59pm on match day.',
      noTime.slice(0, 8).map(m => box(`<div class="row-item"><span><b>${esc(versus(m))}</b><br><small>${when(m)}</small></span>${btn('kickoff', 'Set time', m.id)}</div>`, 'item')).join(''))
  ].filter(Boolean).join('') + (due.length || level.length || ready.length || waiting.length || noTime.length ? '' : box('<b>All caught up.</b><br><small>Nothing needs you right now.</small>'))
    + `<div class="stats">${[['Open bets', pending.length], ['Coins at stake', pending.reduce((t, b) => t + b.stake, 0)], ['Most you could pay out', pending.reduce((t, b) => t + Math.floor(b.stake * b.odds), 0)], ['Coins held by users', users.reduce((t, u) => t + u.coins, 0)]]
      .map(([t, v]) => `<div class="card">${t}<span class="num">${v.toLocaleString()}</span></div>`).join('')}</div>`;
}

function playerStatus(p) {
  if (p.disqualified) return 'Disqualified';
  const t = ties().filter(t => t.f.a === p.id || t.f.b === p.id).at(-1);
  if (!t) return 'Not in the bracket';
  if (t.winner && t.winner !== p.id) return `Knocked out in the ${roundName(t.f.round, true).toLowerCase()}`;
  return `${t.winner ? 'Won' : 'In'} the ${roundName(t.f.round, true).toLowerCase()}`;
}

const SETTINGS = [
  ['Betting', [['min_stake', 'Smallest stake'], ['max_stake', 'Largest stake'], ['draw_chance', 'Chance of a draw (0.2 means 20%)'], ['odds_champion', 'Tournament winner odds'], ['champion_open', 'Keep tournament winner betting open (1 yes, 0 no)']]],
  ['Player match rewards', [['player_win', 'For winning'], ['player_draw', 'For drawing'], ['player_loss', 'For losing']]],
  ['Daily rewards', [['daily_base', 'First day bonus'], ['daily_step', 'Added per streak day'], ['daily_max', 'Largest daily bonus'], ['spin_min', 'Smallest spin prize'], ['spin_max', 'Largest spin prize'], ['streak_bonus', 'Three wins in a row bonus']]]];

async function renderAdmin() {
  const list = $('#list');
  if (list.contains(document.activeElement) && document.activeElement.matches('input,textarea,select')) return;
  const res = await Promise.all([
    db.from('profiles').select().order('username'), db.from('bets').select('*, acca_legs(*)').order('id', { ascending: false }),
    db.from('settings').select().order('key'), db.from('admin_log').select().order('id', { ascending: false }).limit(100),
    db.from('promo_codes').select().order('code'),
    db.from('announcements').select().order('id', { ascending: false })]);
  if (tab !== 'admin') return;
  const failed = res.find(r => r.error);
  if (failed) return list.innerHTML = box(esc(failed.error.message));
  const [users, all, settings, log, promos, posts] = res.map(r => r.data);
  everyBet = all;
  const views = {
    'To do': () => todo(users),
    Matches: () => {
      const shown = matches.filter(m => filter === 'result' ? needsResult(m) : filter === 'next' ? unplayed(m) && !needsResult(m) : !unplayed(m))
        .sort((a, b) => (filter === 'done' ? -1 : 1) * (closeTime(a) - closeTime(b)));
      return `<div class="seg">${[['result', 'Need result'], ['next', 'Coming up'], ['done', 'Finished']].map(([v, t]) => btn('filter', t, v, v === filter ? 'on' : '')).join('')}</div>`
        + (shown.map(matchRow).join('') || box('No matches in this list.'));
    },
    Bracket: () => {
      const ready = nextRound(), feed = ties();
      const odd = feed.filter(t => t.f.round > 1).flatMap(t => {
        const below = feeders(feed, t.f.round, t.f.slot);
        if (!below[0]?.winner || !below[1]?.winner) return [];
        return [t.f.a, t.f.b].filter(id => !below.some(x => x.winner === id)).map(id => `${name(id)} is in ${roundName(t.f.round, true).toLowerCase()} ${t.f.slot} but did not win the ties that feed it.`);
      });
      const loose = feed.filter(t => !t.f.round);
      return `<p class="hint">Tap any box to set or change the players and dates, move it, or decide who goes through.</p>`
        + (ready.length ? btn('nextRound', `Create the ${roundName(ready[0].r).toLowerCase()} (${ready.length} ready)`, '', 'go wide') : '')
        + odd.map(t => box(esc(t), 'warn')).join('') + bracket(true)
        + (loose.length ? `<h3>Matches outside the bracket</h3>${loose.flatMap(t => t.legs).map(matchRow).join('')}` : '');
    },
    Players: () => box(`<div class="inline"><input id="newName" placeholder="Player name" aria-label="Player name"><input id="newClub" placeholder="Club" aria-label="Club">${btn('addPlayer', 'Add player', '', 'go')}</div>`)
      + byName().sort((a, b) => a.disqualified - b.disqualified).map(p => box(`<div class="row-item"><span><b>${esc(p.name)}</b> <small>${esc(p.club)}</small><br><small>${playerStatus(p)}</small></span></div>
        <div class="buttons">${btn('editPlayer', 'Rename', p.id)}${p.disqualified ? btn('reinstate', 'Reinstate', p.id) : btn('disqualify', 'Disqualify', p.id, 'danger')}
        ${every.some(m => m.a === p.id || m.b === p.id) ? '' : btn('delPlayer', 'Delete', p.id, 'danger')}</div>`, `item ${p.disqualified ? 'gone' : ''}`)).join(''),
    People: () => `<input id="search" placeholder="Search by username" aria-label="Search by username" value="${esc(search)}">` + [...users].sort((x, y) => x.approved - y.approved).map(u =>
      `<article class="card item" data-user="${esc(u.username)}" ${u.username.includes(search) ? '' : 'hidden'}>
        <div class="row-item"><span><b>${esc(u.display_name)}</b><br><small>${[u.player_id ? `Plays as ${esc(name(u.player_id))}` : 'Not a player', u.is_admin && 'admin', u.suspended && 'suspended', u.approved === false && 'waiting for approval'].filter(Boolean).join(', ')}</small></span><span class="num">${u.coins.toLocaleString()}</span></div>
        <div class="buttons">${u.approved === false ? btn('approve', 'Approve', u.id, 'go') : ''}${btn('coins', 'Add or remove coins', u.id)}${btn('link', 'Link player', u.id)}${btn('suspend', u.suspended ? 'Unsuspend' : 'Suspend', u.id)}${u.id === me.id ? '' : btn('role', u.is_admin ? 'Remove admin' : 'Make admin', u.id)}</div>
        <details><summary>Bets</summary>${all.filter(b => b.user_id === u.id).map(b => `<small>${esc(describe(b))}, ${b.stake} at ${num(b.odds)}, ${b.note ? 'refunded' : b.status}</small><br>`).join('') || '<small>No bets</small>'}</details></article>`).join(''),
    More: () => `<h3>Tournament winner</h3>${box(btn('champion', 'Declare or undo the winner'))}
      <h3>Announcements</h3>${box(btn('announce', 'Post an announcement', '', 'go') + posts.map(n => `<div class="row-item ${n.active ? '' : 'gone'}"><span>${esc(n.body)}</span>${btn(n.active ? 'hideNews' : 'showNews', n.active ? 'Hide' : 'Show', n.id)}</div>`).join(''))}
      <h3>Promo codes</h3>${box(btn('newPromo', 'New code') + promos.map(c => `<div class="row-item ${c.active ? '' : 'gone'}"><span><b>${esc(c.code)}</b> <small>${c.amount} coins</small></span>
        <button data-act="togglePromo" data-id="${esc(c.code)}" data-amount="${c.amount}" data-on="${c.active}">${c.active ? 'Turn off' : 'Turn on'}</button></div>`).join(''))}
      ${SETTINGS.map(([title, keys]) => `<h3>${title}</h3>${box(keys.map(([k, label]) => {
        const s = settings.find(x => x.key === k);
        return s ? `<div class="row-item"><span>${label}</span><button data-act="setting" data-id="${k}" data-label="${label}" data-v="${s.value}" aria-label="Change ${label}">${s.value}</button></div>` : '';
      }).join(''))}`).join('')}
      <h3>Records</h3>${box(btn('backup', 'Download backup') + `<details><summary>Admin log</summary>${log.map(l => `<p>${esc(l.details)}<br><small>${new Date(l.created_at).toLocaleString()}</small></p>`).join('') || '<p>No admin actions yet.</p>'}</details>`)}`
  };
  const badge = matches.filter(needsResult).length + users.filter(u => u.approved === false).length + ties().filter(t => t.level).length;
  const upgrade = matches.length && matches[0].removed === undefined ? box('<b>Database update needed.</b> Run migration_011.sql in Supabase, then reload.', 'warn') : '';
  const scroller = list.querySelector('.bracket')?.scrollLeft ?? 0;
  list.innerHTML = `${upgrade}<div class="tabs">${Object.keys(views).map(v => btn('section', v === 'To do' && badge ? `${v} <i>${badge}</i>` : v, v, v === section ? 'on' : '')).join('')}</div>` + views[section]();
  const tree = list.querySelector('.bracket'); if (tree) tree.scrollLeft = scroller;
}

async function enterScore(m) {
  const r = await sheet(m.status === 'settled' ? 'Correct the score' : 'Enter the final score',
    `<p class="hint">${legName(m)}</p><div class="scorebox">${field(esc(name(m.a)), `<input name="a" type="number" inputmode="numeric" min="0" max="99" value="${m.score_a ?? ''}" required>`)}
    ${field(esc(name(m.b)), `<input name="b" type="number" inputmode="numeric" min="0" max="99" value="${m.score_b ?? ''}" required>`)}</div>
    <p class="hint">Bets on this match are paid as soon as you save.</p>`, [['ok', 'Save score', 'go']]);
  if (r) await rpc('resolve_match', { p_match: m.id, p_a: +r.a, p_b: +r.b }, 'Score saved and bets settled');
}

async function penalties(m) {
  const r = await sheet('Who won on penalties?', field('Winner', `<select name="p" required>${options([players[m.a], players[m.b]])}</select>`), [['ok', 'Save', 'go']]);
  if (r) await rpc('set_pens', { p_match: m.id, p_winner: +r.p }, 'Penalty winner saved');
}

async function kickOff(m) {
  const now = m.kickoff ? new Date(m.kickoff).toLocaleString('sv-SE', { timeZone: 'Africa/Lagos' }).slice(0, 16).replace(' ', 'T') : m.play_by + 'T18:00';
  const r = await sheet('Kick-off time', `<p class="hint">${esc(versus(m))}. Betting closes at this moment.</p>${field('Lagos time', `<input name="at" type="datetime-local" value="${now}" required>`)}`, [['ok', 'Save time', 'go']]);
  if (r) await rpc('set_kickoff', { p_id: m.id, p_at: r.at + ':00+01:00' }, 'Kick-off saved');
}

// Says what will happen to people's coins before anything is deleted
async function deleteMatch(m) {
  if (!await fetchBets()) return;
  const second = m.first_leg ? m : matches.find(x => x.first_leg === m.id);
  const first = m.first_leg ? matches.find(x => x.id === m.first_leg) : m;
  const both = m.first_leg ? [first, second] : second ? [m, second] : [m];
  const effect = legs => {
    const open = betsOn(legs.map(x => x.id)), singles = open.filter(b => b.market !== 'acca'), accas = open.length - singles.length;
    return `<ul>${singles.length ? `<li>${plural(singles.length, 'open bet')} refunded (${singles.reduce((t, b) => t + b.stake, 0).toLocaleString()} coins)</li>` : '<li>No open single bets</li>'}
      ${accas ? `<li>${plural(accas, 'accumulator')} carries on without it</li>` : ''}
      ${legs.some(x => x.status === 'settled') ? '<li>Finished bets on it are refunded too: winnings and match rewards are taken back, never below zero</li>' : ''}</ul>`;
  };
  const r = await sheet(`Delete ${versus(first)}?`, (m.first_leg
    ? `<p><b>Second leg only</b></p>${effect([m])}<p><b>Whole tie</b></p>${effect(both)}` : effect(both)) + '<p class="hint">This cannot be undone.</p>',
    m.first_leg ? [['leg', 'Delete second leg', 'danger'], ['tie', 'Delete whole tie', 'danger']] : [['tie', second ? 'Delete both legs' : 'Delete match', 'danger']]);
  if (r) await rpc('admin_remove_match', { p_id: r.action === 'leg' ? m.id : first.id }, 'Deleted and refunded');
}

async function manageMatch(id) {
  const m = matches.find(x => x.id === id); if (!m) return;
  if (!await fetchBets()) return;
  const tie = ties().find(t => t.legs.some(x => x.id === id));
  const actions = [['score', m.status === 'settled' ? 'Correct score' : 'Enter score', 'go']];
  if (unplayed(m)) actions.push(['kickoff', 'Set kick-off time'], ['lock', m.status === 'open' ? 'Lock betting' : 'Unlock betting'], ['odds', 'Change odds']);
  if (tie.level) actions.push(['pens', 'Enter penalty winner']);
  if (tie.f.round) actions.push(['slot', 'Edit players, dates or bracket place']);
  if (m.status !== 'void') actions.push(['void', 'Void (not played)']);
  actions.push(['delete', 'Delete match', 'danger']);
  const r = await sheet(versus(m), `<p class="hint">${legName(m)}. ${when(m)}<br>${staked(betsOn([id]))}</p>`, actions);
  if (!r) return;
  if (r.action === 'score') await enterScore(m);
  else if (r.action === 'kickoff') await kickOff(m);
  else if (r.action === 'lock') await rpc('lock_match', { p_match: id, p_locked: m.status === 'open' }, m.status === 'open' ? 'Betting locked' : 'Betting unlocked');
  else if (r.action === 'odds') await changeOdds(m);
  else if (r.action === 'pens') await penalties(tie.legs.at(-1));
  else if (r.action === 'slot') await editSlot(tie.f.round, tie.f.slot);
  else if (r.action === 'delete') await deleteMatch(m);
  else if (await sheet('Void this match?', '<p>All bets on it are refunded. It stays on the site marked as void.</p>', [['ok', 'Void match', 'danger']]))
    await rpc('resolve_match', { p_match: id, p_a: null, p_b: null }, 'Match voided');
}

async function changeOdds(m) {
  const input = (k, label) => field(esc(label), `<input name="${k}" type="number" step="0.01" min="1.01" value="${m['odds_' + k]}" required>`);
  const r = await sheet('Change odds', input('a', name(m.a) + ' wins') + input('d', 'Draw') + input('b', name(m.b) + ' wins') + '<p class="hint">Bets already placed keep their odds.</p>',
    [['ok', 'Save odds', 'go']].concat(m.odds_override ? [['auto', 'Go back to automatic']] : []));
  if (!r) return;
  const auto = r.action === 'auto';
  await rpc('admin_odds', { p_id: m.id, x: auto ? null : +r.a, d: auto ? null : +r.d, y: auto ? null : +r.b }, 'Odds saved');
}

// One dialog for everything about a bracket position
async function editSlot(round, slot) {
  if (!await fetchBets()) return;
  const all = ties(), t = tieAt(all, round, slot), second = t?.legs[1];
  const guess = !t && round > 1 ? feeders(all, round, slot).map(x => x?.winner) : [];
  const a = t?.f.a ?? guess[0], b = t?.f.b ?? guess[1], two = t ? !!second : round < 4;
  const d1 = t?.f.play_by ?? today(), d2 = second?.play_by ?? (two ? d1 : '');
  const positions = 16 >> round, open = t ? betsOn(t.legs.map(x => x.id)) : [];
  const r = await sheet(`${roundName(round, true)}${positions > 1 ? `, match ${slot}` : ''}`,
    `${field('Home in the first leg', `<select name="a">${options(byName(), a, 'Choose a player')}</select>`)}
    ${field('Away in the first leg', `<select name="b">${options(byName(), b, 'Choose a player')}</select>`)}
    <div class="inline">${field('First leg date', `<input name="d1" type="date" value="${d1}">`)}${field('Second leg date', `<input name="d2" type="date" value="${d2}">`)}</div>
    <p class="hint">Leave the second date empty for a single match. ${t ? `Changing dates keeps bets. Changing players refunds them (${staked(open).toLowerCase()}).` : ''}</p>
    ${t && positions > 1 ? field('Position in this round', `<select name="to">${Array.from({ length: positions }, (_, i) => `<option value="${i + 1}" ${i + 1 === slot ? 'selected' : ''}>${i + 1}${tieAt(all, round, i + 1) && i + 1 !== slot ? `: swap with ${esc(versus(tieAt(all, round, i + 1).f))}` : ''}</option>`).join('')}</select>`) : ''}
    ${t ? field('Who goes through', `<select name="adv">${options([players[t.f.a], players[t.f.b]].concat(t.f.advance && t.f.advance !== t.f.a && t.f.advance !== t.f.b ? [players[t.f.advance]] : []), t.f.advance, 'Decided by the scores')}</select>`) : ''}`,
    [['ok', 'Save', 'go']].concat(t ? [['empty', 'Empty this position', 'danger']] : []));
  if (!r) return;
  if (r.action === 'empty') {
    if (await sheet('Empty this position?', `<p>Deletes ${esc(versus(t.f))}. ${staked(open)} will be refunded.</p>`, [['ok', 'Delete and refund', 'danger']]))
      await rpc('admin_set_tie', { p_round: round, p_slot: slot, p_a: null, p_b: null, p_date1: null, p_date2: null }, 'Position emptied');
    return;
  }
  const next = { a: +r.a || null, b: +r.b || null, d1: r.d1 || null, d2: r.d2 || null };
  if (!next.a || !next.b) return toast('Choose both players', true);
  const players_changed = t && (next.a !== t.f.a || next.b !== t.f.b);
  if (players_changed && (open.length || t.legs.some(m => m.status === 'settled'))
      && !await sheet('Replace this match?', `<p>Changing players starts the tie again. ${staked(open)} will be refunded and any scores are removed.</p>`, [['ok', 'Replace and refund', 'danger']])) return;
  const changed = !t || players_changed || next.d1 !== t.f.play_by || next.d2 !== (second?.play_by ?? null);
  if (changed && !await rpc('admin_set_tie', { p_round: round, p_slot: slot, p_a: next.a, p_b: next.b, p_date1: next.d1, p_date2: next.d2 }, 'Bracket saved')) return;
  if (t && !players_changed && (+r.adv || null) !== t.f.advance) {
    const tie = ties().find(x => x.f.id === t.f.id);
    if (!await rpc('admin_set_advance', { p_tie: tie.f.id, p_winner: +r.adv || null }, 'Saved')) return;
  }
  if (r.to && +r.to !== slot) await rpc('admin_move_tie', { p_round: round, p_from: slot, p_to: +r.to }, 'Moved');
}

async function createNextRound() {
  const ready = nextRound();
  if (!ready.length) return toast('No new pairings are ready yet');
  const round = ready[0].r, final = round === 4;
  const r = await sheet(`Create the ${roundName(round).toLowerCase()}`,
    `<ul>${ready.map(t => `<li>${esc(name(t.a))} v ${esc(name(t.b))}</li>`).join('')}</ul>
    <div class="inline">${field(final ? 'Date' : 'First leg date', `<input name="d1" type="date" value="${today()}" required>`)}${field('Second leg date', `<input name="d2" type="date" value="${final ? '' : lagosDay(1)}">`)}</div>
    <p class="hint">Leave the second date empty for single matches.</p>`, [['ok', 'Create matches', 'go']]);
  if (!r) return;
  for (const t of ready) {
    const { error } = await db.rpc('admin_set_tie', { p_round: t.r, p_slot: t.s, p_a: t.a, p_b: t.b, p_date1: r.d1, p_date2: r.d2 || null });
    if (error) { toast(error.message, true); return load(); }
  }
  toast('Matches created. Set their kick-off times next.');
  await load();
}

async function disqualify(p) {
  if (!await fetchBets()) return;
  const t = ties().filter(t => t.f.a === p.id || t.f.b === p.id).at(-1);
  const live = t && (!t.winner || t.winner === p.id);
  const other = live ? players[t.f.a === p.id ? t.f.b : t.f.a] : null;
  const busy = new Set(live ? ties().filter(x => x.f.round === t.f.round).flatMap(x => [x.f.a, x.f.b]) : []);
  const spare = byName().filter(x => !x.disqualified && !busy.has(x.id) && x.id !== p.id);
  const backing = everyBet.filter(b => b.status === 'pending' && b.market === 'champion' && b.pick === String(p.id));
  const radio = (v, title, detail, on) => `<label class="choice"><input type="radio" name="mode" value="${v}" ${on ? 'checked' : ''}><span><b>${title}</b><small>${detail}</small></span></label>`;
  const r = await sheet(`Disqualify ${p.name}?`,
    (live ? `<p class="hint">${roundName(t.f.round, true)} against ${esc(other.name)}. ${staked(betsOn(t.legs.map(m => m.id)))}. What should happen?</p>
      ${radio('walkover', `${esc(other.name)} goes through`, 'Walkover. Unplayed legs are voided and their bets refunded.', true)}
      ${radio('replace', 'Someone takes their place', t.winner ? 'The replacement goes into the next round.' : 'The tie starts again with the new player. Bets on it are refunded.')}
      <div class="replace-with">${field('Replacement', `<select name="who">${options(spare, null, 'Choose a player')}</select>`)}
      ${field('Or a new player\'s name', '<input name="fresh" autocomplete="off">')}</div>
      ${t.winner ? '' : radio('remove', 'Delete the match', 'Leaves the bracket place empty. Bets are refunded.')}`
      : '<p>They are not due to play again, so no matches change.</p>')
    + (backing.length ? `<p class="hint">${plural(backing.length, 'bet')} on ${esc(p.name)} to win the tournament will be refunded.</p>` : ''),
    [['ok', 'Disqualify', 'danger']]);
  if (!r) return;
  const mode = r.mode ?? 'walkover';
  let who = +r.who || null;
  if (mode === 'replace' && r.fresh.trim()) {
    const fresh = r.fresh.trim();
    const { error } = await db.rpc('admin_player', { p_id: null, p_name: fresh, p_club: '' });
    if (error) return toast(error.message, true);
    const made = await db.from('players').select().eq('name', fresh).single();
    if (made.error) return toast(made.error.message, true);
    who = made.data.id;
  }
  if (mode === 'replace' && !who) return toast('Choose or name a replacement', true);
  await rpc('admin_disqualify', { p_player: p.id, p_mode: mode, p_replacement: who }, `${p.name} disqualified`);
}

document.addEventListener('input', e => {
  if (e.target.id !== 'search') return;
  search = e.target.value.toLowerCase();
  document.querySelectorAll('[data-user]').forEach(c => c.hidden = !c.dataset.user.includes(search));
});

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const { act, id } = el.dataset;
  const match = () => matches.find(x => x.id === +id);
  if (act === 'section') { section = id; return renderAdmin(); }
  if (act === 'filter') { filter = id; return renderAdmin(); }
  if (act === 'nextRound') await createNextRound();
  else if (act === 'slot') await editSlot(...id.split('-').map(Number));
  else if (act === 'score') await enterScore(match());
  else if (act === 'pens') await penalties(match());
  else if (act === 'kickoff') await kickOff(match());
  else if (act === 'manage') await manageMatch(+id);
  else if (act === 'delMatch') await deleteMatch(match());
  else if (act === 'disqualify') await disqualify(players[id]);
  else if (act === 'reinstate') await rpc('admin_reinstate', { p_player: +id }, 'Reinstated. Add them to the bracket if they should play.');
  else if (act === 'backup') await backup(el);
  else if (act === 'approve') await rpc('admin_approve', { u: id }, 'Account approved');
  else if (act === 'role') {
    const make = el.textContent === 'Make admin';
    if (await ask(make ? 'Give this user full admin control?' : 'Remove this admin?', null) !== null) await rpc('admin_role', { u: id, p_admin: make }, 'Admin access updated');
  } else if (act === 'coins') {
    const r = await sheet('Add or remove coins', `${field('Coins (use a minus sign to remove)', '<input name="amt" type="number" step="1" required>')}${field('Reason', '<input name="why" required>')}`, [['ok', 'Save', 'go']]);
    if (r && +r.amt) await rpc('admin_coins', { u: id, amt: +r.amt, why: r.why }, 'Coins updated');
  } else if (act === 'suspend' || act === 'link') {
    const { data: u, error } = await db.from('profiles').select().eq('id', id).single();
    if (error) return toast(error.message, true);
    let player = u.player_id;
    if (act === 'link') {
      const r = await sheet(`Which player is ${u.display_name}?`, field('Player', `<select name="p">${options(byName(), player, 'Not a player')}</select>`)
        + '<p class="hint">Players cannot bet on their own matches and earn match rewards.</p>', [['ok', 'Save', 'go']]);
      if (!r) return;
      player = +r.p || null;
    }
    await rpc('admin_user', { u: id, p_suspended: act === 'suspend' ? !u.suspended : u.suspended, p_player: player }, 'User updated');
  } else if (act === 'announce') {
    const body = await ask('Message to everyone');
    if (body) await rpc('admin_announce', { p_id: null, p_body: body, p_active: true }, 'Posted');
  } else if (act === 'hideNews' || act === 'showNews') {
    await rpc('admin_announce', { p_id: +id, p_body: null, p_active: act === 'showNews' }, 'Updated');
  } else if (act === 'champion') {
    const r = await sheet('Tournament winner', field('Result', `<select name="p"><option value="0">Not decided yet</option>${options(byName())}<option value="-1">Cancel the market and refund everyone</option></select>`), [['ok', 'Save and settle bets', 'go']]);
    if (r) await rpc('set_champion', { p: +r.p }, 'Tournament result saved');
  } else if (act === 'newPromo') {
    const r = await sheet('New promo code', field('Code', '<input name="code" required autocapitalize="characters">') + field('Coins', '<input name="amt" type="number" min="1" step="1" required>'), [['ok', 'Save code', 'go']]);
    if (r) await rpc('admin_promo', { p_code: r.code, p_amount: +r.amt, p_active: true }, 'Code saved');
  } else if (act === 'togglePromo') {
    await rpc('admin_promo', { p_code: id, p_amount: +el.dataset.amount, p_active: el.dataset.on !== 'true' }, 'Code saved');
  } else if (act === 'addPlayer') {
    const n = $('#newName').value.trim(), club = $('#newClub').value.trim();
    if (!n) return toast('Type the player name', true);
    document.activeElement.blur();
    if (await rpc('admin_player', { p_id: null, p_name: n, p_club: club }, 'Player added')) renderAdmin();
  } else if (act === 'editPlayer') {
    const p = players[id];
    const r = await sheet('Rename player', field('Name', `<input name="n" value="${esc(p.name)}" required>`) + field('Club', `<input name="club" value="${esc(p.club)}">`), [['ok', 'Save', 'go']]);
    if (r) await rpc('admin_player', { p_id: +id, p_name: r.n, p_club: r.club }, 'Saved');
  } else if (act === 'setting') {
    const r = await sheet(el.dataset.label, `<input name="v" type="number" step="any" value="${el.dataset.v}" aria-label="New value" required>`, [['ok', 'Save', 'go']]);
    if (r) await rpc('admin_setting', { k: id, v: Number(r.v) }, 'Saved');
  } else if (act === 'delPlayer' && await ask(`Delete ${name(id)}?`, null) !== null)
    await rpc('admin_delete', { kind: 'player', p_id: +id }, 'Deleted');
});

// Everything needed to check balances by hand, read in pages because the API caps each request
async function backup(el) {
  el.disabled = true;
  const out = { taken: new Date().toISOString() };
  for (const [table, order] of [['profiles', 'id'], ['players', 'id'], ['matches', 'id'], ['bets', 'id'], ['acca_legs', 'bet_id'], ['ledger', 'id'], ['admin_log', 'id']]) {
    out[table] = [];
    for (let from = 0; ; from += 500) {
      let q = db.from(table).select().order(order);
      if (table === 'acca_legs') q = q.order('match_id');
      const { data, error } = await q.range(from, from + 499);
      if (error) { el.disabled = false; return toast(`Backup failed: ${error.message}`); }
      out[table].push(...data);
      if (data.length < 500) break;
    }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })), download: `reapers-backup-${out.taken.slice(0, 10)}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  el.disabled = false; toast('Backup downloaded');
}
