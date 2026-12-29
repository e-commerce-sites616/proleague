function toast(msg, bad) {
  $('#toast').textContent = msg; $('#toast').hidden = false; $('#toast').classList.toggle('bad', !!bad);
  clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').hidden = true, bad ? 6000 : 3000);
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

// In-app form dialog. Resolves to the field values plus the button pressed, or null if closed.
function sheet(title, body = '', actions = [['ok', 'Confirm', 'go']]) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}<div class="actions">${actions.map(([v, t, c = '']) =>
    `<button value="${v}" class="${c}">${esc(t)}</button>`).join('')}<button value="" class="quiet" formnovalidate>Cancel</button></div></form>`;
  d.returnValue = ''; d.showModal();
  return new Promise(res => d.onclose = () => res(d.returnValue ? { ...Object.fromEntries(new FormData(d.querySelector('form'))), action: d.returnValue } : null));
}
// Replacement for prompt() and confirm(). Pass null as value for a yes/no question.
async function ask(title, value = '', type = 'text') {
  const r = await sheet(title, value === null ? '' : `<input name="v" type="${type}" value="${esc(value)}" aria-label="${esc(title)}">`);
  return r && (r.v ?? '');
}
