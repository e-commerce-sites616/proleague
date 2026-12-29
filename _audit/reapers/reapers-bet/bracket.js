// Every tie has a round (1 to 4) and a slot. Slots 1 and 2 feed slot 1 of the next round, 3 and 4 feed slot 2, and so on.
const tieAt = (all, r, s) => all.find(t => t.f.round === r && t.f.slot === s);
const feeders = (all, r, s) => [tieAt(all, r - 1, 2 * s - 1), tieAt(all, r - 1, 2 * s)];

function bracket(editable) {
  const all = ties();
  return `<div class="bracket">${ROUNDS.map((title, i) => {
    const r = i + 1;
    const slots = Array.from({ length: 16 >> r }, (_, n) => {
      const s = n + 1, t = tieAt(all, r, s);
      const ids = t ? [t.f.a, t.f.b] : r > 1 ? feeders(all, r, s).map(x => x?.winner) : [];
      const rows = [0, 1].map(k => {
        const id = ids[k], score = !t || t.score === 'v' ? '' : t.score === 'w/o' ? (t.winner === id ? 'w/o' : '') : t.score.split(' - ')[k];
        return `<span class="side ${t?.winner ? (t.winner === id ? 'through' : 'out') : ''} ${id ? '' : 'tbd'}"><span>${esc(players[id]?.name ?? 'To be decided')}</span><b>${score}</b></span>`;
      }).join('');
      const cls = `slot ${t ? '' : 'empty'}`;
      return editable
        ? `<button class="${cls}" data-act="slot" data-id="${r}-${s}" aria-label="Edit ${roundName(r, true)} ${s}">${rows}</button>`
        : `<div class="${cls}">${rows}</div>`;
    });
    const pairs = [];
    for (let n = 0; n < slots.length; n += 2) pairs.push(`<div class="pair">${slots.slice(n, n + 2).join('')}</div>`);
    return `<div class="round"><h3>${title}</h3>${pairs.join('')}</div>`;
  }).join('')}</div>`;
}

// Positions whose two feeder ties are decided but which have no fixture yet (earliest round first)
function nextRound() {
  const all = ties(), ready = [];
  for (let r = 2; r <= 4; r++) for (let s = 1; s <= 16 >> r; s++) {
    const [a, b] = feeders(all, r, s).map(t => t?.winner);
    if (a && b && !tieAt(all, r, s) && !all.some(t => t.f.round === r && [t.f.a, t.f.b].some(id => id === a || id === b)))
      ready.push({ r, s, a, b });
  }
  return ready.filter(t => t.r === ready[0].r);
}
