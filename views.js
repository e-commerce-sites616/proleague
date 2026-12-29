const seg = (key, current, items) => `<div class="seg">${items.map(([v, t]) => `<button data-${key}="${v}" class="${v === current ? 'on' : ''}">${t}</button>`).join('')}</div>`;

function history() {
  const pending = bets.filter(b => b.status === 'pending');
  const shown = bets.filter(b => (b.status === 'pending') === (betView === 'pending'));
  return `<div class="stats"><div class="card">Coins at stake<span class="num">${pending.reduce((t, b) => t + b.stake, 0).toLocaleString()}</span></div>
    <div class="card">Could return<span class="num">${pending.reduce((t, b) => t + Math.floor(b.stake * b.odds), 0).toLocaleString()}</span></div></div>`
    + seg('bets', betView, [['pending', 'Running'], ['done', 'Finished']])
    + (shown.map(b => `<article class="card bet ${b.status}"><b>${b.market === 'acca' ? 'Accumulator: ' : ''}${esc(describe(b))}</b><br>
      <small>${b.stake} coins at ${num(b.odds)}, ${b.note ? `refunded: ${esc(b.note.toLowerCase())}` : b.status === 'void' ? 'refunded' : b.status}. ${b.status === 'pending' ? `Returns ${Math.floor(b.stake * b.odds)}.` : ''}</small>
      <div class="buttons"><button data-share="${b.id}">Share</button>${b.status === 'pending' ? `<button data-cancel="${b.id}">Cancel and refund</button>` : ''}</div></article>`).join('')
      || `<p class="card">${betView === 'pending' ? 'No running bets. Pick odds on the Matches tab.' : 'No finished bets yet.'}</p>`);
}

function fixtures() {
  const shown = ties().filter(t => view === 'all' || t.done === (view === 'done'));
  return (me.approved === false ? '<p class="card news">Your account is waiting for an admin to approve it. You can look around, but not bet yet.</p>' : '') + (view === 'open' ? hero() + rewards() : '')
    + seg('view', view, [['open', 'Upcoming'], ['done', 'Results'], ['all', 'All']])
    + (shown.map(t => `<section><p class="round-name">${roundName(t.f.round, true)}</p><h2 class="tie">${esc(players[t.f.a].name)} <span>${t.score}</span> ${esc(players[t.f.b].name)}</h2><p><small>${t.legs.length > 1 ? 'Two legs, aggregate score. ' : ''}${esc(t.note)}</small></p>${qualify(t)}
      ${t.legs.map((m, i) => (t.legs.length > 1 ? `<small>Leg ${i + 1}</small>` : '') + card(m)).join('')}</section>`).join('') || '<p class="card">No matches here yet.</p>')
    + (view === 'open' ? champion() : '') + banner();
}

function render() {
  document.body.dataset.tab = tab;
  $('#bal').textContent = me.coins.toLocaleString() + ' coins';
  picks = picks.filter(l => !me.suspended && (l.market === 'champion' ? champOpen : open.includes(l.m)));
  if (document.activeElement?.id !== 'stake' || !picks.length) slip();
  $('[data-tab=admin]').hidden = !me.is_admin;
  if (tab === 'matches' && (spinning || document.activeElement?.id === 'code')) return;
  if (tab === 'admin') return renderAdmin();
  if (['table', 'leaders', 'profile'].includes(tab)) return renderStats();
  $('#list').innerHTML = tab === 'bets' ? history() : fixtures();
}


function qualify(t) {
  const q = offers.find(o => o.tie === t.f.id);
  if (!q) return '';
  const can = me.approved !== false && !me.suspended && me.player_id !== t.f.a && me.player_id !== t.f.b
    && !bets.some(b => b.market === 'qualify' && b.match_id === t.f.id && b.status === 'pending');
  return `<div class="card match"><b>Who goes through?</b><div class="odds two">${[[t.f.a, q.odds_a], [t.f.b, q.odds_b]].map(([id, o]) =>
    `<button data-q="${t.f.id}" data-pick="${id}" data-odds="${o}" ${can ? '' : 'disabled'}><small>${esc(players[id].name)}</small><span class="num">${num(o)}</span></button>`).join('')}</div></div>`;
}

// The next deadline, front and centre
function hero() {
  const next = matches.filter(m => open.includes(m.id)).sort((a, b) => closeTime(a) - closeTime(b))[0];
  if (!next) return '';
  const tie = ties().find(t => t.legs.some(m => m.id === next.id));
  return `<div class="next"><small>Next to close: ${roundName(next.round, true).toLowerCase()}${tie.legs.length > 1 ? `, leg ${next.first_leg ? 2 : 1}` : ''}</small>
    <h2>${esc(players[next.a].name)} <i>v</i> ${esc(players[next.b].name)}</h2><span>${closes(next)}</span></div>`;
}
