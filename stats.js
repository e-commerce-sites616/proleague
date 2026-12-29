let week = false;

async function standings() {
  const rows = Object.values(players).map(p => {
    const r = { name: p.name, out: p.disqualified, P: 0, W: 0, D: 0, L: 0, GF: 0, GA: 0, Pts: 0 };
    for (const m of matches) {
      if (m.status !== 'settled' || (m.a !== p.id && m.b !== p.id)) continue;
      const [f, a] = m.a === p.id ? [m.score_a, m.score_b] : [m.score_b, m.score_a];
      r.P++; r.GF += f; r.GA += a;
      r[f > a ? 'W' : f < a ? 'L' : 'D']++;
      r.Pts += f > a ? 3 : f === a ? 1 : 0;
    }
    return r;
  }).sort((x, y) => y.Pts - x.Pts || (y.GF - y.GA) - (x.GF - x.GA) || y.GF - x.GF || x.name.localeCompare(y.name));
  const results = matches.filter(m => m.status === 'settled').reverse()
    .map(m => `<div class="line"><span>${esc(players[m.a].name)}</span><b class="num">${m.score_a} - ${m.score_b}</b><span>${esc(players[m.b].name)}</span></div>`).join('');
  const log = (await db.rpc('public_log')).data ?? [];
  const readable = (l, i) => l.what.replace(/^((?:Penalties for )?[Mm]atch) (\d+)/, (all, word, id) => {
    const m = every.find(x => x.id === +id);
    return m ? `${word} ${players[m.a].name} v ${players[m.b].name}${m.first_leg ? ' (leg 2)' : ''}` : all;
  }).replace(/player (\d+)$/, (all, id) => players[id]?.name ?? all)
    + (/^Match \d+: settled/.test(l.what) && log.slice(i + 1).some(x => x.what.startsWith(l.what.split(':')[0] + ': settled')) ? ' (correction)' : '');
  const changes = `<h2>Admin changes</h2><article class="card">${log.map((l, i) => `<p>${esc(readable(l, i))}<br><small>${esc(l.who)}, ${new Date(l.at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })}</small></p>`).join('') || 'No changes yet.'}</article>`;
  return `<h2>Road to the final</h2>${bracket(false)}<h2>Form table</h2><article class="card scroll"><table><tr><th>#</th><th>Player</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr>
    ${rows.map((r, i) => `<tr class="${players[me.player_id]?.name === r.name ? 'me' : ''}"><td>${i + 1}</td><td><b>${esc(r.name)}</b>${r.out ? ' <small>disqualified</small>' : ''}</td><td>${r.P}</td><td>${r.W}</td><td>${r.D}</td><td>${r.L}</td>
      <td>${r.GF - r.GA > 0 ? '+' : ''}${r.GF - r.GA}</td><td class="num">${r.Pts}</td></tr>`).join('')}</table></article>
    <h2>Results</h2><article class="card">${results || 'No results yet.'}</article>${changes}`;
}

async function leaders() {
  const { data, error } = await db.rpc('leaderboard', { p_week: week });
  if (error) return `<p class="card">${esc(error.message)}</p>`;
  const signed = n => (n > 0 ? '+' : '') + n.toLocaleString();
  const top = data.slice(0, 3).map((r, i) => `<div class="card p${i + 1}"><span class="num">${i + 1}</span><b>${esc(r.name)}</b><span class="num">${signed(r.profit)}</span><small>${r.won} of ${r.played} won</small></div>`).join('');
  const rest = data.slice(3).map((r, i) => `<div class="card line"><small>${i + 4}</small><b>${esc(r.name)}</b><span class="num">${signed(r.profit)}</span></div>`).join('');
  return seg('week', week ? '1' : '0', [['0', 'All time'], ['1', 'This week']])
    + `<p><small>Ranked by profit from settled bets.</small></p>`
    + (data.length ? `<div class="podium">${top}</div>${rest}` : '<p class="card">No settled bets yet.</p>');
}

async function profile() {
  const { data, error } = await db.from('ledger').select().eq('user_id', me.id).order('id', { ascending: false }).limit(100);
  if (error) return `<p class="card">${esc(error.message)}</p>`;
  const won = bets.filter(b => b.status === 'won').length, done = won + bets.filter(b => b.status === 'lost').length;
  const words = { welcome: 'Welcome coins', stake: 'Bet placed', refund: 'Refund', payout: 'Winnings', player: 'Match reward', reversal: 'Result correction', daily: 'Daily bonus', spin: 'Daily spin', streak: 'Win streak bonus', promo: 'Promo code' };
  let balance = me.coins;
  const history = data.map(l => {
    const m = every.find(x => x.id === l.match_id), after = balance;
    balance -= l.amount;
    return `<article class="card"><b>${esc(words[l.reason] ?? l.reason)}</b> <span class="num">${l.amount > 0 ? '+' : ''}${l.amount}</span><br>
      <small>${m ? esc(`${players[m.a].name} v ${players[m.b].name}, `) : ''}${new Date(l.created_at).toLocaleString()}, balance ${after}</small></article>`;
  }).join('');
  let run = 0;
  const hot = bets.filter(b => b.status === 'won' || b.status === 'lost')
    .sort((x, y) => x.settled_at.localeCompare(y.settled_at) || x.id - y.id)
    .some(b => (run = b.status === 'won' ? run + 1 : 0) >= 3);
  const badges = [['🥇', 'First Win', 'Win a bet', won > 0], ['🔥', 'Hot Streak', 'Win 3 in a row', hot],
    ['🎯', 'Long Shot', 'Win at odds 5+', bets.some(b => b.status === 'won' && b.odds >= 5)]]
    .map(([icon, title, how, got]) => `<div class="${got ? '' : 'locked'}">${icon}<br><b>${title}</b><br><small>${got ? 'Earned' : how}</small></div>`).join('');
  return `<article class="card hero">${players[me.player_id] ? crest(players[me.player_id]) : ''}<h2>${esc(me.display_name)}</h2><small>Player: ${esc(players[me.player_id]?.name ?? 'none')}</small>
    <p>Win rate: <span class="num">${done ? Math.round(100 * won / done) + '%' : 'no settled bets'}</span>${done ? ` (${won} of ${done})` : ''}</p>
    <div class="odds">${badges}</div><button data-tab="out">Sign out</button></article><h2>Coin history</h2>${history}`;
}

let latest = 0;
async function renderStats() {
  const mine = ++latest, view = tab;
  const html = await (view === 'table' ? standings() : view === 'leaders' ? leaders() : profile());
  if (mine === latest && tab === view) $('#list').innerHTML = html;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-week]');
  if (el) { week = el.dataset.week === '1'; renderStats(); }
});
