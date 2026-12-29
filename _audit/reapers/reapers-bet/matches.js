function crest(p) {
  const hue = [...(p.club || p.name)].reduce((t, c) => t * 31 + c.charCodeAt(0), 0) % 360;
  return `<span class="badge" style="--h:${hue}">${esc(p.name.slice(0, 2))}</span>`;
}
function team(id) {
  const p = players[id];
  const form = matches.filter(m => m.status === 'settled' && (m.a === id || m.b === id)).slice(-5)
    .map(m => m.score_a === m.score_b ? 'D' : (m.a === id) === (m.score_a > m.score_b) ? 'W' : 'L')
    .map(r => `<i class="dot ${r}">${r}</i>`).join('');
  return `<div>${crest(p)}<b>${esc(p.name)}</b><br><small>${esc(p.club)} ${form}</small></div>`;
}
function banner() {
  const list = more.has(-1) ? feed : feed.slice(0, 1);
  return news.map(n => `<article class="card news">📣 ${esc(n.body)}</article>`).join('') +
    `<article class="card"><b>Live activity</b> <button data-more="-1">${more.has(-1) ? 'Less' : 'More'}</button><br>
    ${list.map(a => `<small>${esc(a.body)}</small>`).join('<br>') || '<small>Nothing yet. Place the first bet.</small>'}</article>`;
}
function option(l, text, can) {
  const on = picks.some(p => p.m === l.m && p.market === l.market && p.pick === l.pick);
  return `<button data-m="${l.m ?? ''}" data-mk="${l.market}" data-k="${l.pick}" class="${on ? 'on' : ''}" ${can ? '' : 'disabled'}>
    <small>${esc(text)}</small> <span class="num">${num(price(l))}</span>${arrow(l)}</button>`;
}

function card(m) {
  const own = me.player_id === m.a || me.player_id === m.b;
  const has = market => bets.some(b => b.match_id === m.id && b.market === market && b.status === 'pending');
  const live = open.includes(m.id) && !own && !me.suspended && me.approved !== false;
  const opt = (market, k, text) => option({ m: m.id, market, pick: k }, text, live && !has(market));
  const score = picks.find(p => p.m === m.id && p.market === 'score')?.pick;
  const walkover = matches.some(x => x.id === (m.first_leg ?? m.id) && x.advance);
  const note = m.status === 'settled' ? 'Full time' : m.status === 'void' ? (walkover ? 'Walkover, not played' : 'Void') : own ? 'Your match' :
    open.includes(m.id) ? closes(m) : m.first_leg && matches.some(x => x.id === m.first_leg && ['open', 'locked'].includes(x.status)) ? 'Opens after the 1st leg' : 'Closed';
  const extra = !more.has(m.id) ? '' : `<div class="odds two">${opt('goals', 'over', 'Over 2.5')}${opt('goals', 'under', 'Under 2.5')}
    ${opt('btts', 'yes', 'Both score')}${opt('btts', 'no', 'Not both')}</div>
    <p><button data-score-pick="${m.id}" ${live && !has('score') ? '' : 'disabled'} class="${score ? 'on' : ''}">Exact score ${score ?? ''} <span class="num">${score ? num(price({ m: m.id, market: 'score', pick: score })) : ''}</span></button></p>`;
  const admin = me.is_admin ? `<button class="manage" data-manage="${m.id}">Manage match</button>` : '';
  if (note === 'Opens after the 1st leg') return `<article class="card later"><div class="line"><b>${esc(players[m.a].name)}</b><small>v</small><b>${esc(players[m.b].name)}</b></div><small>${note}</small> ${admin}</article>`;
  return `<article class="card match"><div class="status ${open.includes(m.id) && closeTime(m) - Date.now() < 108e5 ? 'soon' : ''}"><span>${note}</span>${m.kickoff ? `<span>${new Date(m.kickoff).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : ''}</div><div class="teams">${team(m.a)}
    <span class="num">${m.status === 'settled' ? `${m.score_a} - ${m.score_b}` : 'v'}</span>${team(m.b)}</div>
    ${record(m)}<div class="odds">${opt('winner', 'a', players[m.a].name)}${opt('winner', 'd', 'Draw')}${opt('winner', 'b', players[m.b].name)}</div>${extra}
    ${bets.filter(b => b.status === 'pending' && b.match_id === m.id).map(b => `<p class="mine">Your bet: ${esc(selection(b))}, ${b.stake} coins</p>`).join('')}<div class="foot"><button class="link" data-more="${m.id}">${more.has(m.id) ? 'Fewer' : 'More'} markets</button>${admin}</div></article>`;
}

function champion() {
  const can = champOpen && me.player_id == null && !me.suspended && !bets.some(b => b.market === 'champion' && b.status === 'pending');
  const list = !more.has(0) ? '' : `<div class="odds">${Object.values(players).filter(p => !p.disqualified).map(p => option({ market: 'champion', pick: String(p.id) }, p.name, can)).join('')}</div>`;
  return `<article class="card"><button data-more="0">Tournament winner at ${num(S.odds_champion)}</button> <small>${champOpen ? '' : 'Closed'}</small>${list}</article>`;
}



function closes(m) {
  const h = Math.floor((closeTime(m) - Date.now()) / 36e5);
  return h < 1 ? 'Closes within the hour' : h < 24 ? `Closes in ${h}h` : `Closes in ${Math.floor(h / 24)}d ${h % 24}h`;
}
const ROUNDS = ['Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'];
const roundName = (r, one) => !r ? 'Extra match' : one && r > 1 && r < 4 ? ROUNDS[r - 1].slice(0, -1) : ROUNDS[r - 1];

// Aggregate is shown from the first leg's home player. Same rules as tie_winner() in the database.
function ties() {
  return matches.filter(m => !m.first_leg).map(f => {
    const s = matches.find(m => m.first_leg === f.id), legs = s ? [f, s] : [f];
    const played = legs.filter(m => m.status === 'settled');
    const x = played.reduce((t, m) => t + (m.a === f.a ? m.score_a : m.score_b), 0);
    const y = played.reduce((t, m) => t + (m.a === f.a ? m.score_b : m.score_a), 0);
    const over = legs.every(m => m.status === 'settled' || m.status === 'void');
    const winner = f.advance || (!over || !played.length ? null : x > y ? f.a : y > x ? f.b : (s ?? f).pen_winner);
    const score = played.length ? `${x} - ${y}` : f.advance ? 'w/o' : 'v';
    const level = !winner && over && played.length > 0;
    const note = winner ? `${players[winner].name} goes through${f.advance ? (played.length ? ' (decided by admin)' : ' by walkover') : x === y ? ' on penalties' : ''}` : level ? 'Level: penalties to be entered' : '';
    return { f, legs, done: !!f.advance || (over && !level), level, winner, score, note };
  }).sort((p, q) => (p.f.round ?? 9) - (q.f.round ?? 9) || (p.f.slot ?? 99) - (q.f.slot ?? 99) || p.f.id - q.f.id);
}
const closeTime = m => new Date(m.kickoff || m.play_by + 'T23:59:00+01:00');

function record(m) {
  const line = id => {
    const played = matches.filter(x => x.status === 'settled' && (x.a === id || x.b === id));
    const sum = own => played.reduce((t, x) => t + ((x.a === id) === own ? x.score_a : x.score_b), 0);
    return played.length ? `${sum(true)} scored, ${sum(false)} conceded in ${played.length}` : 'No results yet';
  };
  const first = matches.find(x => x.id === m.first_leg && x.status === 'settled');
  return `${first ? `<p class="first">Leg 1: ${esc(players[first.a].name)} ${first.score_a} - ${first.score_b} ${esc(players[first.b].name)}</p>` : ''}
    ${matches.some(x => x.status === 'settled' && [x.a, x.b].some(id => id === m.a || id === m.b)) ? `<div class="record"><small>${line(m.a)}</small><small>${line(m.b)}</small></div>` : ''}`;
}
