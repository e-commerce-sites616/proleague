function slip() {
  $('#slip').hidden = !picks.length;
  if (!picks.length) return;
  const odds = picks.reduce((t, l) => t * price(l), 1), stake = $('#stake')?.value ?? 100;
  $('#slip').innerHTML = `<div class="leg"><b>${picks.length > 1 ? `Accumulator, ${picks.length} picks` : 'Single bet'}</b><span class="num">${num(odds)}</span><button data-min aria-label="Show or hide bet slip">▾</button></div>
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

function choose(l) {
  const same = picks.find(p => p.m === l.m && p.market === l.market && p.pick === l.pick);
  const rest = picks.filter(p => p.m !== l.m && p.market !== 'champion');
  if (same) picks = picks.filter(p => p !== same);
  else if (l.market === 'champion') picks = [l];
  else if (rest.length === 5) return toast('Five selections at most');
  else picks = [...rest, l];
  render(); slip();
}

