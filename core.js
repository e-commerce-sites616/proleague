const db = supabase.createClient(CONFIG.url, CONFIG.key);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let extra = {}, offers = [], view = 'open', betView = 'pending', reload, tab = 'matches', me, players = {}, matches = [], every = [], bets = [], open = [], claims = [], picks = [], S = {}, champOpen, more = new Set(), channel, news = [], feed = [];

async function rpc(fn, args, ok) {
  const { error } = await db.rpc(fn, args);
  toast(error ? error.message : ok, error);
  await load();
  return !error;
}

async function load() {
  const { data: { session } } = await db.auth.getSession();
  document.body.classList.toggle('out', !session);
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
  every = res[2].data; matches = every.filter(m => !m.removed); bets = res[3].data; open = res[4].data; claims = res[5].data;
  S = Object.fromEntries(res[6].data.map(s => [s.key, s.value])); champOpen = res[7].data; news = res[8].data; feed = res[9].data;
  offers = (await db.rpc('qualify_offers')).data ?? [];
  extra = (await db.rpc('all_odds')).data ?? {};
  celebrate();
  channel ||= db.channel('live').on('postgres_changes', { event: '*', schema: 'public' }, () => { clearTimeout(reload); reload = setTimeout(load, 300); }).subscribe();
  render();
}

const label = (m, k) => k === 'd' ? 'Draw' : players[k === 'a' ? m.a : m.b].name;

const num = v => Number(v).toFixed(2);
function price(l) {
  if (l.market === 'champion') return +S.odds_champion;
  if (l.market === 'winner') return +every.find(m => m.id === l.m)['odds_' + l.pick];
  const own = extra[l.m]?.[l.market === 'score' ? l.pick : `${l.market}_${l.pick}`];
  if (own || (l.market === 'score' && extra[l.m])) return +(own ?? 50);
  return +S[{ goals: 'odds_' + l.pick, btts: 'odds_btts_' + l.pick, score: 'odds_score' }[l.market]];
}
function selection(l) {
  if (l.market === 'qualify') return `${players[l.pick]?.name} to go through`;
  if (l.market === 'champion') return `${players[l.pick]?.name} to win the tournament`;
  const m = every.find(x => x.id === (l.m ?? l.match_id));
  const what = { winner: () => label(m, l.pick), goals: () => l.pick + ' 2.5 goals', btts: () => 'both score: ' + l.pick, score: () => 'exact score ' + l.pick }[l.market]();
  return `${what} (${players[m.a].name} v ${players[m.b].name})`;
}
const describe = b => b.market === 'acca' ? b.acca_legs.map(selection).join(' + ') : selection(b);

function arrow(l) {
  if (l.market !== 'winner') return '';
  const m = every.find(x => x.id === l.m), was = +m['prev_' + l.pick], now = +m['odds_' + l.pick];
  return !was || was === now ? '' : now > was ? '<b class="up" title="Odds went up">▲</b>' : '<b class="down" title="Odds went down">▼</b>';
}
