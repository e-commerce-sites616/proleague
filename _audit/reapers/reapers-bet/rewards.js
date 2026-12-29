let rewardsOpen = false, spinning = false;
const lagosDay = offset => new Date(Date.now() + offset * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });

function rewards() {
  const today = lagosDay(0), claim = (kind, day) => claims.find(c => c.kind === kind && c.day === day);
  const daily = claim('daily', today), spun = claim('spin', today), ok = me.approved !== false && !me.suspended;
  const streak = (daily || claim('daily', lagosDay(-1)))?.streak ?? 0;
  const next = daily ? streak : streak + 1, first = Math.floor((next - 1) / 7) * 7 + 1;
  const worth = d => Math.min(+S.daily_base + +S.daily_step * (d - 1), +S.daily_max);
  const left = Math.ceil((new Date(lagosDay(1) + 'T00:00:00+01:00') - Date.now()) / 36e5);
  let run = 0;
  bets.filter(b => b.status === 'won' || b.status === 'lost')
    .sort((x, y) => (x.settled_at ?? '').localeCompare(y.settled_at ?? '') || x.id - y.id)
    .forEach(b => run = b.status === 'won' ? (run + 1) % 3 : 0);
  const ready = ok ? !daily + !spun : 0;
  const head = `<button class="rw-head" data-rewards aria-expanded="${rewardsOpen}"><b>Rewards</b><span>${ready ? `${ready} ready to claim` : ok ? `More in ${left}h` : 'Locked'} ${rewardsOpen ? '▴' : '▾'}</span></button>`;
  if (!rewardsOpen) return `<article class="card rewards">${head}</article>`;
  const days = Array.from({ length: 7 }, (_, i) => first + i).map(d =>
    `<div class="day ${d <= streak ? 'got' : d === next ? 'next' : ''}"><small>Day ${d}</small><b>${d <= streak ? '✓' : worth(d)}</b></div>`).join('');
  return `<article class="card rewards">${head}
    <p>${streak ? `${streak}-day streak` : 'Claim daily to build a streak'}</p><div class="days">${days}</div>
    <button class="go wide" data-claim="daily" ${daily || !ok ? 'disabled' : ''}>${daily ? `Claimed ${daily.amount}. Back in ${left}h` : `Claim ${worth(next)} coins`}</button>
    <div class="spin"><div id="wheel"></div><div><b>Daily spin</b><br><small>Win ${+S.spin_min} to ${+S.spin_max} coins</small><br>
      <button data-claim="spin" ${spun || !ok ? 'disabled' : ''}>${spun ? `Won ${spun.amount} today` : 'Spin'}</button></div></div>
    <p><small>Win streak: ${run} of 3 wins towards a ${+S.streak_bonus} coin bonus</small></p><progress max="3" value="${run}"></progress>
    <div class="row"><input id="code" placeholder="Promo code" aria-label="Promo code" value="${esc($('#code')?.value)}"><button data-promo ${ok ? '' : 'disabled'}>Redeem</button></div></article>`;
}

async function claimReward(el, kind) {
  const code = $('#code')?.value.trim();
  if (!kind && !code) return toast('Type a promo code first');
  el.disabled = true; spinning = true;
  const { data, error } = kind ? await db.rpc('claim', { p_kind: kind }) : await db.rpc('redeem', { p_code: code });
  if (!error && kind === 'spin' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('#wheel')?.classList.add('turn');
    await new Promise(r => setTimeout(r, 2500));
  }
  spinning = false;
  if (!error && !kind) $('#code').value = '';
  toast(error ? error.message : `You got ${data} coins`);
  if (!error) burst(['🪙'], 10);
  await load();
}
