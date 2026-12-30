import { details } from './details.js';
import { rewards } from './rewards.js';
import { champion } from './champion.js';
import { economy } from './economy.js';
<<<<<<< HEAD
=======
import { booking } from './booking.js';
>>>>>>> 796fcd7 (Add booking and rewards features)
import { manage, reopen } from './manage.js';
import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { createHash, randomBytes } from 'node:crypto';
import { pool } from './db.js';
import { TeamSchema, PlayerSchema, MatchdaySchema, FixtureSchema, ResultSchema, BulkSchema, BulkResultSchema, AccountSchema, NewsSchema, FullSnapshotSchema, calculateMatchOdds, calculatePlayerProps } from '@league/shared';
const app = Fastify({ logger: true });
await app.register(cors, { methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'], origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174').split(',').map(x => x.trim()), credentials: true });
await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
const adminOnly = async (req, reply) => { const token = process.env.ADMIN_TOKEN; if (!token)
    return reply.code(503).send({ error: 'ADMIN_TOKEN is not configured' }); if (req.headers.authorization !== `Bearer ${token}`)
    return reply.code(401).send({ error: 'Admin authentication required' }); };
const accountAuth = async (req, reply) => { const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''); if (!token)
    return reply.code(401).send({ error: 'Account token required' }); const hash = createHash('sha256').update(token).digest('hex'); const r = await pool.query('select id,username,display_name,play_balance,is_suspended from accounts where access_token_hash=$1', [hash]); if (!r.rowCount)
    return reply.code(401).send({ error: 'Invalid account token' }); if (r.rows[0].is_suspended)
    return reply.code(403).send({ error: 'Account is suspended' }); req.account = r.rows[0]; };
const audit = async (actor, action, entity, id, payload) => pool.query('insert into audit_log(actor,action,entity,entity_id,payload) values($1,$2,$3,$4,$5)', [actor, action, entity, id, JSON.stringify(payload)]);
function validated(schema, body, reply) { const p = schema.safeParse(body); if (!p.success) {
    reply.code(400).send({ error: 'Validation failed', issues: p.error.issues });
    return;
} return p.data; }
async function fixtureOdds(f, db = pool) { const history = await db.query("select id,home_team_id,away_team_id,home_goals,away_goals,completed_at from fixtures where status='completed' and (home_team_id in($1,$2) or away_team_id in($1,$2)) order by completed_at desc limit 10", [f.home_team_id, f.away_team_id]); const matches = history.rows.map((x) => ({ id: x.id, homeTeamId: x.home_team_id, awayTeamId: x.away_team_id, homeGoals: x.home_goals, awayGoals: x.away_goals, playedAt: new Date(x.completed_at).toISOString(), status: 'completed' })); const margin = Number((await db.query('select margin from odds_config where id=true')).rows[0]?.margin ?? .06); const market = calculateMatchOdds(f.home_team_id, f.away_team_id, matches, margin); const players = await db.query('select id,name,team_id from players where active and team_id in($1,$2)', [f.home_team_id, f.away_team_id]); const props = []; for (const p of players.rows) {
    const hist = await db.query(`select s.*,f.completed_at from player_match_stats s join fixtures f on f.id=s.fixture_id where s.player_id=$1 and f.status='completed' order by f.completed_at desc limit 5`, [p.id]);
    const inputs = hist.rows.map((x) => ({ matchId: x.fixture_id, playedAt: new Date(x.completed_at).toISOString(), minutes: x.minutes, goals: x.goals, assists: x.assists, shots: x.shots ?? undefined, cards: x.yellow_cards + x.red_cards, cleanSheet: x.clean_sheet }));
    for (const o of calculatePlayerProps(p.id, inputs, margin)) {
        props.push({ ...o, selection: o.market === 'shots' || o.market === 'cards' ? `${p.id}:1` : p.id, inputs: { ...o.inputs, playerName: p.name, teamId: p.team_id } });
    }
} return [...market, ...props].map(o => ({ fixture_id: f.id, market: o.market, selection: o.selection, probability: o.probability, decimal_odds: o.odds, inputs: o.inputs, overridden: false, suspended: false })); }
async function publishOdds(fixtureId, odds) { for (const o of odds) {
    const old = (await pool.query('select decimal_odds,overridden from computed_odds where fixture_id=$1 and market=$2 and selection=$3', [fixtureId, o.market, o.selection])).rows[0];
    await pool.query(`insert into computed_odds(fixture_id,market,selection,probability,decimal_odds,inputs) values($1,$2,$3,$4,$5,$6) on conflict(fixture_id,market,selection) do update set probability=excluded.probability,decimal_odds=excluded.decimal_odds,inputs=excluded.inputs,updated_at=now() where computed_odds.overridden=false`, [fixtureId, o.market, o.selection, o.probability, o.decimal_odds, JSON.stringify(o.inputs)]);
    if (old && !old.overridden && Number(old.decimal_odds) !== Number(o.decimal_odds))
        await pool.query('insert into odds_movements(fixture_id,market,selection,previous_odds,current_odds) values($1,$2,$3,$4,$5)', [fixtureId, o.market, o.selection, old.decimal_odds, o.decimal_odds]);
} }
app.get('/health', async () => ({ ok: true, service: 'league-api' }));
app.get('/api/standings', async (req) => { const view = ['home', 'away', 'form'].includes(req.query?.view) ? req.query.view : 'overall'; const [ts, fs] = await Promise.all([pool.query('select * from teams order by name'), pool.query("select * from fixtures where status='completed' order by completed_at,kickoff_at")]); const rows = ts.rows.map((t) => { const played = fs.rows.filter((f) => f.home_team_id === t.id || f.away_team_id === t.id).filter((f) => view === 'home' ? f.home_team_id === t.id : view === 'away' ? f.away_team_id === t.id : true); const last = played.slice(-5).map((f) => { const home = f.home_team_id === t.id, gf = home ? f.home_goals : f.away_goals, ga = home ? f.away_goals : f.home_goals; return { fixture_id: f.id, opponent_id: home ? f.away_team_id : f.home_team_id, goals_for: gf, goals_against: ga, result: gf > ga ? 'W' : gf < ga ? 'L' : 'D' }; }); const x = { ...t, mp: played.length, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, last5: last }; for (const f of played) {
    const home = f.home_team_id === t.id, gf = home ? f.home_goals : f.away_goals, ga = home ? f.away_goals : f.home_goals;
    x.gf += gf;
    x.ga += ga;
    if (gf > ga) {
        x.w++;
        x.pts += 3;
    }
    else if (gf === ga) {
        x.d++;
        x.pts++;
    }
    else
        x.l++;
} x.gd = x.gf - x.ga; return x; }); rows.sort((a, b) => view === 'form' ? b.last5.reduce((s, r) => s + (r.result === 'W' ? 3 : r.result === 'D' ? 1 : 0), 0) - a.last5.reduce((s, r) => s + (r.result === 'W' ? 3 : r.result === 'D' ? 1 : 0), 0) || b.gd - a.gd || a.name.localeCompare(b.name) : b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.name.localeCompare(b.name)); return rows; });
app.get('/api/teams', async () => (await pool.query('select * from teams order by name')).rows);
app.get('/api/teams/:id', async (req, reply) => { const team = (await pool.query('select * from teams where id=$1', [req.params.id])).rows[0]; if (!team)
    return reply.code(404).send({ error: 'Team not found' }); const squad = await pool.query(`select p.*,count(*) filter(where s.minutes>0)::int appearances,coalesce(sum(s.goals),0)::int goals,coalesce(sum(s.assists),0)::int assists,coalesce(sum(s.goals+s.assists),0)::int goal_assists,count(*) filter(where s.clean_sheet)::int clean_sheets,coalesce(sum(s.yellow_cards+s.red_cards),0)::int cards from players p left join player_match_stats s on s.player_id=p.id where p.team_id=$1 and p.active group by p.id order by p.shirt_number nulls last,p.name`, [team.id]); const recent = await pool.query(`select f.*,h.name home_team,a.name away_team from fixtures f join teams h on h.id=f.home_team_id join teams a on a.id=f.away_team_id where f.status='completed' and $1 in(f.home_team_id,f.away_team_id) order by f.completed_at desc limit 10`, [team.id]); return { ...team, squad: squad.rows, recent_results: recent.rows }; });
app.get('/api/players', async () => (await pool.query('select p.*,t.name team_name from players p join teams t on t.id=p.team_id where p.active order by t.name,p.name')).rows);
app.get('/api/players/:id/stats', async (req, reply) => { const p = (await pool.query('select p.*,t.name team_name from players p join teams t on t.id=p.team_id where p.id=$1', [req.params.id])).rows[0]; if (!p)
    return reply.code(404).send({ error: 'Player not found' }); const r = await pool.query(`select pms.*,f.kickoff_at,f.completed_at,h.name home_team,a.name away_team,f.home_goals,f.away_goals from player_match_stats pms join fixtures f on f.id=pms.fixture_id join teams h on h.id=f.home_team_id join teams a on a.id=f.away_team_id where pms.player_id=$1 and f.status='completed' order by f.completed_at desc limit 20`, [p.id]); const s = r.rows; return { player: p, totals: { appearances: s.filter(x => x.minutes > 0).length, minutes: s.reduce((n, x) => n + x.minutes, 0), goals: s.reduce((n, x) => n + x.goals, 0), assists: s.reduce((n, x) => n + x.assists, 0), goal_assists: s.reduce((n, x) => n + x.goals + x.assists, 0), clean_sheets: s.filter(x => x.clean_sheet).length, shots: s.reduce((n, x) => n + (x.shots ?? 0), 0), yellow_cards: s.reduce((n, x) => n + x.yellow_cards, 0), red_cards: s.reduce((n, x) => n + x.red_cards, 0) }, last5: s.slice(0, 5).reverse() }; });
app.get('/api/matchdays', async () => (await pool.query('select * from matchdays order by number')).rows);
app.get('/api/news', async () => (await pool.query('select * from news_posts where published_at is not null order by pinned desc,published_at desc')).rows);
app.get('/api/news/:slug', async (req, reply) => { const r = await pool.query('select * from news_posts where slug=$1 and published_at is not null', [req.params.slug]); if (!r.rowCount)
    return reply.code(404).send({ error: 'Article not found' }); return r.rows[0]; });
app.get('/api/fixtures', async () => (await pool.query(`select f.*,h.name home_team,a.name away_team,md.number matchday_number from fixtures f join teams h on h.id=f.home_team_id join teams a on a.id=f.away_team_id join matchdays md on md.id=f.matchday_id order by f.kickoff_at`)).rows);
app.get('/api/stats', async () => { const r = await pool.query(`select p.id player_id,p.name player_name,p.team_id,t.name team_name,count(*) filter(where s.minutes>0)::int appearances,coalesce(sum(s.minutes),0)::int minutes,coalesce(sum(s.goals),0)::int goals,coalesce(sum(s.assists),0)::int assists,coalesce(sum(s.goals+s.assists),0)::int goal_assists,count(*) filter(where s.clean_sheet)::int clean_sheets,coalesce(sum(s.shots),0)::int shots,coalesce(sum(s.yellow_cards),0)::int yellow_cards,coalesce(sum(s.red_cards),0)::int red_cards from players p join teams t on t.id=p.team_id left join player_match_stats s on s.player_id=p.id group by p.id,t.name order by goals desc,assists desc,p.name`); const rows = r.rows; return { goals: [...rows].sort((a, b) => b.goals - a.goals), assists: [...rows].sort((a, b) => b.assists - a.assists), goal_assists: [...rows].sort((a, b) => b.goal_assists - a.goal_assists), clean_sheets: [...rows].sort((a, b) => b.clean_sheets - a.clean_sheets), cards: [...rows].sort((a, b) => (b.yellow_cards + b.red_cards) - (a.yellow_cards + a.red_cards)), appearances: [...rows].sort((a, b) => b.appearances - a.appearances) }; });
app.get('/api/fixtures/:id/odds', async (req, reply) => { const stored = await pool.query('select * from computed_odds where fixture_id=$1 order by market,selection', [req.params.id]); if (stored.rowCount) {
    const movements = await pool.query(`select distinct on(market,selection) market,selection,current_odds-previous_odds movement from odds_movements where fixture_id=$1 order by market,selection,created_at desc,id desc`, [req.params.id]);
    const byKey = new Map(movements.rows.map((m) => [`${m.market}/${m.selection}`, Number(m.movement)]));
    return stored.rows.map((o) => ({ ...o, movement: byKey.get(`${o.market}/${o.selection}`) ?? 0 }));
} const f = (await pool.query('select * from fixtures where id=$1', [req.params.id])).rows[0]; if (!f)
    return reply.code(404).send({ error: 'Fixture not found' }); return fixtureOdds(f); });
app.get('/api/fixtures/:id/form', async (req, reply) => { const f = (await pool.query('select * from fixtures where id=$1', [req.params.id])).rows[0]; if (!f)
    return reply.code(404).send({ error: 'Fixture not found' }); const rows = await pool.query(`select id,home_team_id,away_team_id,home_goals,away_goals,completed_at from fixtures where status='completed' and (home_team_id in($1,$2) or away_team_id in($1,$2)) order by completed_at desc`, [f.home_team_id, f.away_team_id]); const matches = rows.rows.map(x => ({ ...x, playedAt: new Date(x.completed_at).toISOString(), status: 'completed' })); return { home: matches.filter(x => x.home_team_id === f.home_team_id || x.away_team_id === f.home_team_id).slice(0, 5), away: matches.filter(x => x.home_team_id === f.away_team_id || x.away_team_id === f.away_team_id).slice(0, 5) }; });
app.post('/api/admin/fixtures/:id/odds/recalculate', { preHandler: adminOnly }, async (req, reply) => { const f = (await pool.query('select * from fixtures where id=$1', [req.params.id])).rows[0]; if (!f)
    return reply.code(404).send({ error: 'Fixture not found' }); let odds = await fixtureOdds(f); if (req.query?.publish === 'true') {
    await publishOdds(f.id, odds);
    await audit('admin', 'recalculate', 'odds', f.id, { count: odds.length });
    odds = await pool.query('select * from computed_odds where fixture_id=$1 order by market,selection', [f.id]).then((r) => r.rows);
} return { published: req.query?.publish === 'true', odds }; });
app.post('/api/admin/teams', { preHandler: adminOnly }, async (req, reply) => { const x = validated(TeamSchema, req.body, reply); if (!x)
    return; const r = await pool.query('insert into teams(name,slug,short_name,crest_url,primary_color,secondary_color,bio) values($1,$2,$3,$4,$5,$6,$7) returning *', [x.name, x.slug, x.shortName ?? null, x.crestUrl ?? null, x.primaryColor, x.secondaryColor, x.bio]); await audit('admin', 'create', 'team', r.rows[0].id, x); return r.rows[0]; });
app.post('/api/admin/players', { preHandler: adminOnly }, async (req, reply) => { const x = validated(PlayerSchema, req.body, reply); if (!x)
    return; const r = await pool.query('insert into players(team_id,name,position,shirt_number,active) values($1,$2,$3,$4,$5) returning *', [x.teamId, x.name, x.position ?? null, x.shirtNumber ?? null, x.active]); await audit('admin', 'create', 'player', r.rows[0].id, x); return r.rows[0]; });
app.post('/api/admin/matchdays', { preHandler: adminOnly }, async (req, reply) => { const x = validated(MatchdaySchema, req.body, reply); if (!x)
    return; const r = await pool.query('insert into matchdays(number,name,starts_at) values($1,$2,$3) returning *', [x.number, x.name ?? null, x.startsAt ?? null]); await audit('admin', 'create', 'matchday', r.rows[0].id, x); return r.rows[0]; });
app.post('/api/admin/fixtures', { preHandler: adminOnly }, async (req, reply) => { const x = validated(FixtureSchema, req.body, reply); if (!x)
    return; const r = await pool.query('insert into fixtures(matchday_id,home_team_id,away_team_id,kickoff_at,status) values($1,$2,$3,$4,$5) returning *', [x.matchdayId, x.homeTeamId, x.awayTeamId, x.kickoffAt, x.status]); await audit('admin', 'create', 'fixture', r.rows[0].id, x); return r.rows[0]; });
app.post('/api/admin/fixtures/:id/result', { preHandler: adminOnly }, async (req, reply) => { const x = validated(ResultSchema, req.body, reply); if (!x)
    return; const c = await pool.connect(); try {
    await c.query('begin');
    const fixture = (await c.query('select * from fixtures where id=$1 for update', [req.params.id])).rows[0];
    if (!fixture) {
        await c.query('rollback');
        return reply.code(404).send({ error: 'Fixture not found' });
    }
    await c.query("update fixtures set home_goals=$2,away_goals=$3,status='completed',completed_at=now() where id=$1", [fixture.id, x.homeGoals, x.awayGoals]);
    await reopen(c, fixture.id);
    await c.query('delete from player_match_stats where fixture_id=$1', [fixture.id]);
    for (const s of x.playerStats)
        await c.query(`insert into player_match_stats(fixture_id,player_id,minutes,goals,assists,shots,yellow_cards,red_cards,clean_sheet) values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(fixture_id,player_id) do update set minutes=excluded.minutes,goals=excluded.goals,assists=excluded.assists,shots=excluded.shots,yellow_cards=excluded.yellow_cards,red_cards=excluded.red_cards,clean_sheet=excluded.clean_sheet`, [fixture.id, s.playerId, s.minutes, s.goals, s.assists, s.shots ?? null, s.yellowCards, s.redCards, s.cleanSheet]);
    const pending = await c.query('select * from bets where fixture_id=$1 and status=\'pending\' for update', [fixture.id]);
    let graded = 0;
    for (const bet of pending.rows) {
        let won = false, voided = false;
        const result = x.homeGoals > x.awayGoals ? 'home' : x.homeGoals < x.awayGoals ? 'away' : 'draw', total = x.homeGoals + x.awayGoals, btts = x.homeGoals > 0 && x.awayGoals > 0;
        switch (bet.market) {
            case '1x2':
                won = bet.selection === result;
                break;
            case 'draw_no_bet':
                if (result === 'draw')
                    voided = true;
                else
                    won = bet.selection === result;
                break;
            case 'double_chance':
                won = bet.selection === 'home_or_draw' ? (result === 'home' || result === 'draw') : bet.selection === 'draw_or_away' ? (result === 'draw' || result === 'away') : (result !== 'draw');
                break;
            case 'total_goals':
                won = bet.selection === 'over_2_5' ? total >= 3 : total < 3;
                break;
            case 'btts':
                won = bet.selection === 'yes' ? btts : !btts;
                break;
            case 'clean_sheet':
                won = bet.selection === 'home_yes' ? x.awayGoals === 0 : bet.selection === 'away_yes' ? x.homeGoals === 0 : x.homeGoals > 0 || x.awayGoals > 0;
                break;
            case 'anytime_goalscorer':
            case 'assist':
            case 'goal_or_assist':
            case 'shots':
            case 'cards': {
                const [playerId, line] = bet.selection.split(':');
                const stat = await c.query('select * from player_match_stats where fixture_id=$1 and player_id=$2', [fixture.id, playerId]);
                const s = stat.rows[0];
                won = !!s && (bet.market === 'anytime_goalscorer' ? s.goals > 0 : bet.market === 'assist' ? s.assists > 0 : bet.market === 'goal_or_assist' ? s.goals + s.assists > 0 : bet.market === 'shots' ? Number(s.shots ?? 0) >= Number(line ?? 1) : s.yellow_cards + s.red_cards > 0);
                break;
            }
        }
        const status = voided ? 'void' : won ? 'won' : 'lost';
        await c.query('update bets set status=$2,settled_at=now() where id=$1', [bet.id, status]);
        if (voided || won) {
            const amount = voided ? Number(bet.stake) : Math.floor(Number(bet.stake) * Number(bet.decimal_odds));
            await c.query('update accounts set play_balance=play_balance+$2 where id=$1', [bet.account_id, amount]);
            await c.query('insert into balance_ledger(account_id,amount,reason,fixture_id,bet_id) values($1,$2,$3,$4,$5)', [bet.account_id, amount, voided ? 'void_refund' : 'bet_payout', fixture.id, bet.id]);
        }
        graded++;
    }
    await c.query("insert into audit_log(actor,action,entity,entity_id,payload) values('admin','settle','fixture',$1,$2)", [fixture.id, JSON.stringify({ ...x, graded })]);
    await c.query('commit');
    return { ok: true, fixtureId: fixture.id, graded };
}
catch (e) {
    await c.query('rollback');
    throw e;
}
finally {
    c.release();
} });
app.post('/api/admin/fixtures/:id/settle', { preHandler: adminOnly }, async (req, reply) => {
    const forwarded = await app.inject({ method: 'POST', url: `/api/admin/fixtures/${req.params.id}/result`, headers: { authorization: req.headers.authorization, 'content-type': 'application/json' }, payload: req.body });
    if (forwarded.statusCode >= 400)
        return reply.code(forwarded.statusCode).send(forwarded.json());
    const fixture = (await pool.query('select home_goals,away_goals from fixtures where id=$1', [req.params.id])).rows[0];
    const c = await pool.connect();
    try {
        await c.query('begin');
        const legs = await c.query("select l.* from bet_slip_legs l join bet_slips s on s.id=l.slip_id where l.fixture_id=$1 and l.status='pending' and s.status='pending' for update of l,s", [req.params.id]);
        const result = fixture.home_goals > fixture.away_goals ? 'home' : fixture.home_goals < fixture.away_goals ? 'away' : 'draw', total = fixture.home_goals + fixture.away_goals, btts = fixture.home_goals > 0 && fixture.away_goals > 0;
        for (const l of legs.rows) {
            let won = false, voided = false;
            switch (l.market) {
                case '1x2':
                    won = l.selection === result;
                    break;
                case 'draw_no_bet':
                    if (result === 'draw')
                        voided = true;
                    else
                        won = l.selection === result;
                    break;
                case 'double_chance':
                    won = l.selection === 'home_or_draw' ? (result === 'home' || result === 'draw') : l.selection === 'draw_or_away' ? (result === 'draw' || result === 'away') : (result !== 'draw');
                    break;
                case 'total_goals':
                    won = l.selection === 'over_2_5' ? total >= 3 : total < 3;
                    break;
                case 'btts':
                    won = l.selection === 'yes' ? btts : !btts;
                    break;
                case 'clean_sheet':
                    won = l.selection === 'home_yes' ? fixture.away_goals === 0 : l.selection === 'away_yes' ? fixture.home_goals === 0 : fixture.home_goals > 0 || fixture.away_goals > 0;
                    break;
                case 'anytime_goalscorer':
                case 'assist':
                case 'goal_or_assist':
                case 'shots':
                case 'cards': {
                    const [playerId, line] = l.selection.split(':');
                    const q = await c.query('select * from player_match_stats where fixture_id=$1 and player_id=$2', [l.fixture_id, playerId]), s = q.rows[0];
                    won = !!s && (l.market === 'anytime_goalscorer' ? s.goals > 0 : l.market === 'assist' ? s.assists > 0 : l.market === 'goal_or_assist' ? s.goals + s.assists > 0 : l.market === 'shots' ? Number(s.shots ?? 0) >= Number(line ?? 1) : s.yellow_cards + s.red_cards > 0);
                    break;
                }
            }
            await c.query('update bet_slip_legs set status=$2,settled_at=now() where id=$1', [l.id, voided ? 'void' : won ? 'won' : 'lost']);
        }
        const finished = await c.query("select s.* from bet_slips s where s.status='pending' and exists(select 1 from bet_slip_legs l where l.slip_id=s.id and l.fixture_id=$1) and not exists(select 1 from bet_slip_legs l where l.slip_id=s.id and l.status='pending') for update", [req.params.id]);
        for (const s of finished.rows) {
            const all = await c.query('select status,decimal_odds from bet_slip_legs where slip_id=$1', [s.id]);
            const lost = all.rows.some((l) => l.status === 'lost'), odds = all.rows.filter((l) => l.status !== 'void').reduce((n, l) => n * Number(l.decimal_odds), 1), voidAll = all.rows.every((l) => l.status === 'void'), status = lost ? 'lost' : voidAll ? 'void' : 'won';
            await c.query('update bet_slips set status=$2,settled_at=now() where id=$1', [s.id, status]);
            if (status !== 'lost') {
                const payout = voidAll ? Number(s.stake) : Math.floor(Number(s.stake) * odds);
                await c.query('update bet_slips set potential_payout=$2 where id=$1', [s.id, payout]);
                await c.query('update accounts set play_balance=play_balance+$2 where id=$1', [s.account_id, payout]);
                await c.query("insert into balance_ledger(account_id,amount,reason) values($1,$2,'slip_payout')", [s.account_id, payout]);
            }
        }
        await c.query("insert into audit_log(actor,action,entity,entity_id,payload) values('admin','settle_slips','fixture',$1,$2)", [req.params.id, JSON.stringify({ graded: legs.rowCount, closed: finished.rowCount })]);
        await c.query('commit');
        return { ...forwarded.json(), slipLegsGraded: legs.rowCount, slipsClosed: finished.rowCount };
    }
    catch (e) {
        await c.query('rollback');
        throw e;
    }
    finally {
        c.release();
    }
});
app.post('/api/admin/import/:entity/dry-run', { preHandler: adminOnly }, async (req, reply) => { const schemas = { teams: BulkSchema(TeamSchema), players: BulkSchema(PlayerSchema), matchdays: BulkSchema(MatchdaySchema), fixtures: BulkSchema(FixtureSchema), news: BulkSchema(NewsSchema) }; const entity = req.params.entity, schema = schemas[entity]; if (!schema)
    return reply.code(404).send({ error: 'Unsupported entity' }); const x = validated(schema, req.body, reply); if (!x)
    return; const lookups = { teams: (v) => pool.query('select * from teams where slug=$1', [v.slug]), players: (v) => pool.query('select * from players where team_id=$1 and name=$2', [v.teamId, v.name]), matchdays: (v) => pool.query('select * from matchdays where number=$1', [v.number]), fixtures: (v) => v.id ? pool.query('select * from fixtures where id=$1', [v.id]) : pool.query('select * from fixtures where matchday_id=$1 and home_team_id=$2 and away_team_id=$3 and kickoff_at=$4', [v.matchdayId, v.homeTeamId, v.awayTeamId, v.kickoffAt]), news: (v) => pool.query('select * from news_posts where slug=$1', [v.slug]) }; const diff = []; for (const proposed of x.items) {
    const current = (await lookups[entity](proposed)).rows[0] ?? null;
    diff.push({ operation: current ? 'conflict' : 'create', key: proposed.id ?? proposed.slug ?? proposed.number ?? proposed.name ?? proposed.kickoffAt, current, proposed });
} return { entity, count: diff.length, valid: true, conflicts: diff.filter(d => d.operation === 'conflict').length, diff: diff.slice(0, 100), note: 'Preview only. No database rows were changed; conflicts are reported before import.' }; });
app.post('/api/admin/import/:entity', { preHandler: adminOnly }, async (req, reply) => { const entity = req.params.entity, schemas = { teams: BulkSchema(TeamSchema), players: BulkSchema(PlayerSchema), matchdays: BulkSchema(MatchdaySchema), fixtures: BulkSchema(FixtureSchema), news: BulkSchema(NewsSchema) }, schema = schemas[entity]; if (!schema)
    return reply.code(404).send({ error: 'Unsupported entity' }); const x = validated(schema, req.body, reply); if (!x)
    return; const c = await pool.connect(); try {
    await c.query('begin');
    const ids = [];
    for (const v of x.items) {
        let r;
        if (entity === 'teams')
            r = await c.query('insert into teams(name,slug,short_name,crest_url,primary_color,secondary_color,bio) values($1,$2,$3,$4,$5,$6,$7) returning id', [v.name, v.slug, v.shortName ?? null, v.crestUrl ?? null, v.primaryColor, v.secondaryColor, v.bio]);
        if (entity === 'players')
            r = await c.query('insert into players(team_id,name,position,shirt_number,active) values($1,$2,$3,$4,$5) returning id', [v.teamId, v.name, v.position ?? null, v.shirtNumber ?? null, v.active]);
        if (entity === 'matchdays')
            r = await c.query('insert into matchdays(number,name,starts_at) values($1,$2,$3) returning id', [v.number, v.name ?? null, v.startsAt ?? null]);
        if (entity === 'fixtures')
            r = await c.query('insert into fixtures(matchday_id,home_team_id,away_team_id,kickoff_at,status) values($1,$2,$3,$4,$5) returning id', [v.matchdayId, v.homeTeamId, v.awayTeamId, v.kickoffAt, v.status]);
        if (entity === 'news')
            r = await c.query('insert into news_posts(title,slug,summary,body,image_url,category,pinned,team_id,matchday_id,published_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id', [v.title, v.slug, v.summary, v.body, v.imageUrl ?? null, v.category, v.pinned, v.teamId ?? null, v.matchdayId ?? null, v.publishedAt ?? null]);
        ids.push(r.rows[0].id);
    }
    await c.query('insert into audit_log(actor,action,entity,payload) values($1,$2,$3,$4)', ['admin', 'bulk_import', entity, JSON.stringify({ count: ids.length, ids })]);
    await c.query('commit');
    return { entity, imported: ids.length, ids };
}
catch (e) {
    await c.query('rollback');
    throw e;
}
finally {
    c.release();
} });
app.put('/api/admin/odds-config', { preHandler: adminOnly }, async (req, reply) => { const margin = Number(req.body?.margin); if (!Number.isFinite(margin) || margin < 0 || margin > .5)
    return reply.code(400).send({ error: 'margin must be between 0 and 0.5' }); await pool.query('update odds_config set margin=$1,updated_at=now() where id=true', [margin]); await audit('admin', 'update', 'odds_config', null, { margin }); return { margin }; });
app.patch('/api/admin/odds/:fixtureId/:market/:selection', { preHandler: adminOnly }, async (req, reply) => { const odds = Number(req.body?.odds), suspended = typeof req.body?.suspended === 'boolean' ? req.body.suspended : false; if (!Number.isFinite(odds) || odds < 1.01 || odds > 1000)
    return reply.code(400).send({ error: 'odds must be between 1.01 and 1000' }); const previous = (await pool.query('select decimal_odds from computed_odds where fixture_id=$1 and market=$2 and selection=$3', [req.params.fixtureId, req.params.market, req.params.selection])).rows[0]; const r = await pool.query(`update computed_odds set decimal_odds=$4,overridden=true,suspended=$5,updated_at=now() where fixture_id=$1 and market=$2 and selection=$3 returning *`, [req.params.fixtureId, req.params.market, req.params.selection, odds, suspended]); if (!r.rowCount)
    return reply.code(404).send({ error: 'Odds selection not found' }); if (previous && Number(previous.decimal_odds) !== odds)
    await pool.query('insert into odds_movements(fixture_id,market,selection,previous_odds,current_odds) values($1,$2,$3,$4,$5)', [req.params.fixtureId, req.params.market, req.params.selection, previous.decimal_odds, odds]); await audit('admin', 'override', 'odds', req.params.fixtureId, { market: req.params.market, selection: req.params.selection, odds, suspended }); return r.rows[0]; });
app.post('/api/admin/news', { preHandler: adminOnly }, async (req, reply) => { const b = req.body ?? {}; if (typeof b.title !== 'string' || !b.title.trim() || typeof b.slug !== 'string' || typeof b.summary !== 'string' || typeof b.body !== 'string')
    return reply.code(400).send({ error: 'title, slug, summary and body are required' }); const r = await pool.query('insert into news_posts(title,slug,summary,body,image_url,category,pinned,team_id,matchday_id,published_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *', [b.title, b.slug, b.summary, b.body, b.imageUrl ?? null, b.category ?? 'league', Boolean(b.pinned), b.teamId ?? null, b.matchdayId ?? null, b.publishedAt ?? null]); await audit('admin', 'create', 'news', r.rows[0].id, b); return r.rows[0]; });
app.post('/api/accounts', async (req, reply) => { const x = validated(AccountSchema, req.body, reply); if (!x)
    return; const token = randomBytes(32).toString('base64url'), hash = createHash('sha256').update(token).digest('hex'); try {
    const r = await pool.query('insert into accounts(username,display_name,access_token_hash) values($1,$2,$3) returning id,username,display_name,play_balance', [x.username.toLowerCase(), x.displayName ?? x.username, hash]);
    return reply.code(201).send({ ...r.rows[0], token });
}
catch (e) {
    if (e.code === '23505')
        return reply.code(409).send({ error: 'Username is already taken' });
    throw e;
} });
app.get('/api/account/me', { preHandler: accountAuth }, async (req) => req.account);
app.get('/api/account/bets', { preHandler: accountAuth }, async (req) => (await pool.query(`select b.*,f.kickoff_at,f.status fixture_status,h.name home_team,a.name away_team,md.number matchday_number from bets b join fixtures f on f.id=b.fixture_id join teams h on h.id=f.home_team_id join teams a on a.id=f.away_team_id join matchdays md on md.id=f.matchday_id where b.account_id=$1 order by b.placed_at desc`, [req.account.id])).rows);
app.get('/api/account/slips', { preHandler: accountAuth }, async (req) => (await pool.query(`select s.*,coalesce(json_agg(json_build_object('id',l.id,'fixture_id',l.fixture_id,'market',l.market,'selection',l.selection,'decimal_odds',l.decimal_odds,'status',l.status,'home_team',h.name,'away_team',a.name,'kickoff_at',f.kickoff_at,'matchday_number',md.number) order by l.id) filter(where l.id is not null),'[]') legs from bet_slips s left join bet_slip_legs l on l.slip_id=s.id left join fixtures f on f.id=l.fixture_id left join teams h on h.id=f.home_team_id left join teams a on a.id=f.away_team_id left join matchdays md on md.id=f.matchday_id where s.account_id=$1 group by s.id order by s.placed_at desc`, [req.account.id])).rows);
app.post('/api/account/slips', { preHandler: accountAuth }, async (req, reply) => { const { selections, stake } = req.body ?? {}, amount = Number(stake); if (!Array.isArray(selections) || selections.length < 1 || selections.length > 10 || !Number.isSafeInteger(amount) || amount < 10)
    return reply.code(400).send({ error: 'Select 1–10 markets and enter an integer stake of at least 10' }); const unique = new Set(selections.map((x) => `${x.fixtureId}|${x.market}|${x.selection}`)); if (unique.size !== selections.length)
    return reply.code(400).send({ error: 'The slip contains duplicate selections' }); if (selections.length > 5 || new Set(selections.map((x) => x?.fixtureId)).size !== selections.length)
    return reply.code(400).send({ error: 'An accumulator takes up to 5 picks, one per match' }); const c = await pool.connect(); try {
    await c.query('begin');
    const acc = (await c.query('select play_balance,is_suspended from accounts where id=$1 for update', [req.account.id])).rows[0];
    if (!acc || acc.is_suspended || Number(acc.play_balance) < amount) {
        await c.query('rollback');
        return reply.code(409).send({ error: 'Account cannot cover this stake' });
    }
    let combined = 1;
    const legs = [];
    for (const item of selections) {
        if (typeof item.fixtureId !== 'string' || typeof item.market !== 'string' || typeof item.selection !== 'string') {
            await c.query('rollback');
            return reply.code(400).send({ error: 'Each selection needs fixtureId, market and selection' });
        }
        const f = (await c.query("select * from fixtures where id=$1 and status='scheduled' and kickoff_at>now() for share", [item.fixtureId])).rows[0];
        if (!f) {
            await c.query('rollback');
            return reply.code(409).send({ error: 'One or more selected fixtures are closed' });
        }
        let odd = (await c.query('select decimal_odds,suspended from computed_odds where fixture_id=$1 and market=$2 and selection=$3', [item.fixtureId, item.market, item.selection])).rows[0];
        if (!odd) {
            const found = (await fixtureOdds(f, c)).find((o) => o.market === item.market && o.selection === item.selection);
            if (found)
                odd = { decimal_odds: found.decimal_odds, suspended: false };
        }
        if (!odd || odd.suspended) {
            await c.query('rollback');
            return reply.code(409).send({ error: 'One or more selected markets are suspended or unavailable' });
        }
        const decimal = Number(odd.decimal_odds);
        combined *= decimal;
        legs.push({ ...item, decimal });
    }
    combined = Number(combined.toFixed(2));
    const slip = await c.query('insert into bet_slips(account_id,stake,combined_odds,potential_payout) values($1,$2,$3,$4) returning *', [req.account.id, amount, combined, Math.floor(amount * combined)]);
    for (const l of legs)
        await c.query('insert into bet_slip_legs(slip_id,fixture_id,market,selection,decimal_odds) values($1,$2,$3,$4,$5)', [slip.rows[0].id, l.fixtureId, l.market, l.selection, l.decimal]);
    await c.query('update accounts set play_balance=play_balance-$2 where id=$1', [req.account.id, amount]);
    await c.query("insert into balance_ledger(account_id,amount,reason) values($1,$2,'slip_stake')", [req.account.id, -amount]);
    await c.query('commit');
    await audit(req.account.username, 'place', 'bet_slip', slip.rows[0].id, { selections: legs.length, stake: amount });
    return reply.code(201).send({ ...slip.rows[0], legs: legs.length });
}
catch (e) {
    await c.query('rollback');
    throw e;
}
finally {
    c.release();
} });
app.post('/api/account/bets', { preHandler: accountAuth }, async (req, reply) => { const { fixtureId, market, selection, stake } = req.body ?? {}; const amount = Number(stake); if (typeof fixtureId !== 'string' || typeof market !== 'string' || typeof selection !== 'string' || !Number.isSafeInteger(amount) || amount < 10)
    return reply.code(400).send({ error: 'fixtureId, market, selection and an integer stake of at least 10 are required' }); const c = await pool.connect(); try {
    await c.query('begin');
    const fixture = (await c.query("select * from fixtures where id=$1 and status='scheduled' and kickoff_at>now() for update", [fixtureId])).rows[0];
    if (!fixture) {
        await c.query('rollback');
        return reply.code(409).send({ error: 'Fixture is not open for betting' });
    }
    if (req.account.play_balance < amount) {
        await c.query('rollback');
        return reply.code(409).send({ error: 'Insufficient balance' });
    }
    let odd = (await c.query('select decimal_odds,suspended from computed_odds where fixture_id=$1 and market=$2 and selection=$3', [fixtureId, market, selection])).rows[0];
    if (!odd) {
        const calculated = await fixtureOdds(fixture, c), found = calculated.find(o => o.market === market && o.selection === selection);
        if (found)
            odd = { decimal_odds: found.decimal_odds, suspended: false };
    }
    if (!odd || odd.suspended) {
        await c.query('rollback');
        return reply.code(409).send({ error: 'Market is unavailable' });
    }
    const b = await c.query('insert into bets(account_id,fixture_id,market,selection,stake,decimal_odds) values($1,$2,$3,$4,$5,$6) returning *', [req.account.id, fixtureId, market, selection, amount, odd.decimal_odds]);
    await c.query('update accounts set play_balance=play_balance-$2 where id=$1', [req.account.id, amount]);
    await c.query("insert into balance_ledger(account_id,amount,reason,fixture_id,bet_id) values($1,$2,'stake',$3,$4)", [req.account.id, -amount, fixtureId, b.rows[0].id]);
    await c.query('commit');
    return reply.code(201).send({ ...b.rows[0], potential_payout: Math.floor(amount * Number(odd.decimal_odds)) });
}
catch (e) {
    await c.query('rollback');
    if (e.code === '23505')
        return reply.code(409).send({ error: 'Bet could not be placed' });
    throw e;
}
finally {
    c.release();
} });
app.get('/api/admin/session', { preHandler: adminOnly }, async () => ({ authenticated: true }));
app.get('/api/admin/news', { preHandler: adminOnly }, async () => (await pool.query('select * from news_posts order by created_at desc')).rows);
app.get('/api/admin/bets', { preHandler: adminOnly }, async (req) => { const status = typeof req.query?.status === 'string' ? req.query.status : null; return (await pool.query(`select b.id,'single' kind,b.status,b.market,b.selection,b.stake,b.decimal_odds,b.placed_at,a.username,f.id fixture_id,h.name home_team,aw.name away_team from bets b join accounts a on a.id=b.account_id join fixtures f on f.id=b.fixture_id join teams h on h.id=f.home_team_id join teams aw on aw.id=f.away_team_id where ($1::text is null or b.status=$1) union all select s.id,'slip' kind,s.status,'accumulator' market,s.id::text selection,s.stake,s.combined_odds decimal_odds,s.placed_at,a.username,null,null,null from bet_slips s join accounts a on a.id=s.account_id where ($1::text is null or s.status=$1) order by placed_at desc limit 500`, [status])).rows; });
app.get('/api/admin/odds-config', { preHandler: adminOnly }, async () => (await pool.query('select margin,team_prior_goals,updated_at from odds_config where id=true')).rows[0]);
app.get('/api/admin/snapshots', { preHandler: adminOnly }, async () => (await pool.query("select id,created_at,payload->>'createdAt' source_created_at from snapshots where entity='full' order by id desc limit 50")).rows);
app.post('/api/admin/snapshots/import', { preHandler: adminOnly }, async (req, reply) => { const x = validated(FullSnapshotSchema, req.body, reply); if (!x)
    return; const counts = Object.fromEntries(Object.entries(x).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])); if (req.query?.dryRun !== 'false')
    return { dryRun: true, valid: true, counts, note: 'Snapshot import preview only. Send ?dryRun=false to save it for restore.' }; const r = await pool.query("insert into snapshots(entity,entity_id,payload) values('full',null,$1) returning id,created_at", [JSON.stringify(x)]); await audit('admin', 'import_snapshot', 'full', String(r.rows[0].id), counts); return { imported: true, id: r.rows[0].id, createdAt: r.rows[0].created_at, counts }; });
app.post('/api/admin/results/dry-run', { preHandler: adminOnly }, async (req, reply) => { const x = validated(BulkResultSchema, req.body, reply); if (!x)
    return; const ids = x.items.map((i) => i.fixtureId), found = await pool.query('select id,home_goals,away_goals,status from fixtures where id=any($1::uuid[])', [ids]); const byId = new Map(found.rows.map((f) => [f.id, f])); const diff = x.items.map((i) => ({ fixtureId: i.fixtureId, exists: byId.has(i.fixtureId), before: byId.get(i.fixtureId) ?? null, after: { homeGoals: i.homeGoals, awayGoals: i.awayGoals }, playerStats: i.playerStats.length })); return { valid: diff.every((d) => d.exists), count: diff.length, diff }; });
app.post('/api/admin/results', { preHandler: adminOnly }, async (req, reply) => { const x = validated(BulkResultSchema, req.body, reply); if (!x)
    return; const preview = await pool.query('select id from fixtures where id=any($1::uuid[])', [x.items.map((i) => i.fixtureId)]); if (preview.rowCount !== x.items.length)
    return reply.code(400).send({ error: 'Every fixtureId must exist; no result was written' }); const results = []; for (const i of x.items) {
    const r = await app.inject({ method: 'POST', url: `/api/admin/fixtures/${i.fixtureId}/settle`, headers: { authorization: req.headers.authorization, 'content-type': 'application/json' }, payload: { homeGoals: i.homeGoals, awayGoals: i.awayGoals, playerStats: i.playerStats } });
    if (r.statusCode >= 400)
        return reply.code(r.statusCode).send({ error: 'Bulk result stopped after an item failed', fixtureId: i.fixtureId, response: r.json() });
    results.push(r.json());
} await audit('admin', 'bulk_settle', 'fixtures', null, { count: results.length }); return { settled: results.length, results }; });
app.patch('/api/admin/news/:id', { preHandler: adminOnly }, async (req, reply) => { const x = validated(NewsSchema.partial(), req.body, reply); if (!x)
    return; const map = { title: 'title', slug: 'slug', summary: 'summary', body: 'body', imageUrl: 'image_url', category: 'category', pinned: 'pinned', teamId: 'team_id', matchdayId: 'matchday_id', publishedAt: 'published_at' }, keys = Object.keys(x); if (!keys.length)
    return reply.code(400).send({ error: 'No changes supplied' }); const sets = keys.map((k, i) => `\"${map[k]}\"=$${i + 2}`).join(','); const args = keys.map(k => x[k]); const r = await pool.query(`update news_posts set ${sets} where id=$1 returning *`, [req.params.id, ...args]); if (!r.rowCount)
    return reply.code(404).send({ error: 'Article not found' }); await audit('admin', 'update', 'news', req.params.id, x); return r.rows[0]; });
app.delete('/api/admin/news/:id', { preHandler: adminOnly }, async (req, reply) => { const r = await pool.query('delete from news_posts where id=$1 returning id', [req.params.id]); if (!r.rowCount)
    return reply.code(404).send({ error: 'Article not found' }); await audit('admin', 'delete', 'news', req.params.id, {}); return { deleted: true, id: req.params.id }; });
const exportTables = { teams: 'teams', players: 'players', matchdays: 'matchdays', fixtures: 'fixtures', results: 'fixtures', player_stats: 'player_match_stats', news: 'news_posts', accounts: 'accounts', bets: 'bets', slips: 'bet_slips', odds: 'computed_odds' };
app.get('/api/admin/export/:entity', { preHandler: adminOnly }, async (req, reply) => { const table = exportTables[req.params.entity]; if (!table)
    return reply.code(404).send({ error: 'Unsupported export entity' }); const r = await pool.query(`select * from ${table} order by 1`); await audit('admin', 'export', req.params.entity, null, { count: r.rowCount }); return { entity: req.params.entity, exportedAt: new Date().toISOString(), items: r.rows }; });
app.post('/api/admin/snapshots', { preHandler: adminOnly }, async (req) => { const names = ['teams', 'players', 'matchdays', 'fixtures', 'player_match_stats', 'computed_odds', 'odds_config', 'accounts', 'bets', 'bet_slips', 'bet_slip_legs', 'balance_ledger', 'odds_movements', 'news_posts', 'details', 'reward_claims', 'promo_codes', 'champion_market', 'champion_bets']; const snapshot = { version: 1, createdAt: new Date().toISOString() }; for (const name of names)
    snapshot[name] = (await pool.query(`select * from ${name} order by 1`)).rows; const r = await pool.query("insert into snapshots(entity,entity_id,payload) values('full',null,$1) returning id,created_at", [JSON.stringify(snapshot)]); await audit('admin', 'snapshot', 'full', String(r.rows[0].id), { tables: names.length }); return { id: r.rows[0].id, createdAt: r.rows[0].created_at, counts: Object.fromEntries(names.map(n => [n, snapshot[n].length])) }; });
app.get('/api/admin/snapshots/:id', { preHandler: adminOnly }, async (req, reply) => { const r = await pool.query('select id,entity,payload,created_at from snapshots where id=$1', [req.params.id]); if (!r.rowCount)
    return reply.code(404).send({ error: 'Snapshot not found' }); return r.rows[0]; });
app.post('/api/admin/snapshots/:id/restore', { preHandler: adminOnly }, async (req, reply) => { const snap = (await pool.query('select payload from snapshots where id=$1', [req.params.id])).rows[0]; if (!snap)
    return reply.code(404).send({ error: 'Snapshot not found' }); const orders = [['teams', ['id']], ['players', ['id']], ['matchdays', ['id']], ['fixtures', ['id']], ['player_match_stats', ['fixture_id', 'player_id']], ['computed_odds', ['fixture_id', 'market', 'selection']], ['odds_config', ['id']], ['accounts', ['id']], ['bets', ['id']], ['bet_slips', ['id']], ['bet_slip_legs', ['id']], ['balance_ledger', ['id']], ['odds_movements', ['id']], ['news_posts', ['id']], ['details', ['key']], ['reward_claims', ['account_id', 'kind', 'day']], ['promo_codes', ['code']], ['champion_market', ['team_id']], ['champion_bets', ['id']]]; const plan = orders.flatMap(([table, keys]) => (snap.payload[table] ?? []).map((row) => ({ table, keys, row }))); if (req.query?.dryRun !== 'false')
    return { dryRun: true, snapshotId: req.params.id, rows: plan.length, entities: plan.reduce((a, p) => (a[p.table] = (a[p.table] ?? 0) + 1, a), {}), note: 'No data changed. Send ?dryRun=false to upsert snapshot rows.' }; const c = await pool.connect(); try {
    await c.query('begin');
    for (const { table, keys, row } of plan) {
        const cols = Object.keys(row).filter((k) => /^[a-z_]+$/.test(k));
        if (!cols.length)
            continue;
        const qcols = cols.map((k) => `\"${k}\"`).join(','), vals = cols.map((_, i) => `$${i + 1}`).join(','), conflict = keys.map((k) => `\"${k}\"`).join(','), updates = cols.filter((k) => !keys.includes(k));
        const clause = updates.length ? `do update set ${updates.map((k) => `\"${k}\"=excluded.\"${k}\"`).join(',')}` : 'do nothing';
        await c.query(`insert into ${table}(${qcols}) values(${vals}) on conflict(${conflict}) ${clause}`, cols.map((k) => row[k]));
    }
    await c.query("select setval(pg_get_serial_sequence('balance_ledger','id'),coalesce((select max(id) from balance_ledger),1),exists(select 1 from balance_ledger))");
    await c.query("select setval(pg_get_serial_sequence('odds_movements','id'),coalesce((select max(id) from odds_movements),1),exists(select 1 from odds_movements))");
    await c.query('commit');
    await audit('admin', 'restore', 'snapshot', String(req.params.id), { rows: plan.length });
    return { restored: true, rows: plan.length };
}
catch (e) {
    await c.query('rollback');
    throw e;
}
finally {
    c.release();
} });
manage(app, pool, adminOnly);
details(app, pool, adminOnly);
rewards(app, pool, accountAuth);
champion(app, pool, accountAuth);
economy(app, pool, adminOnly);
<<<<<<< HEAD
=======
booking(app, pool, accountAuth);
>>>>>>> 796fcd7 (Add booking and rewards features)
app.get('/api/admin/audit', { preHandler: adminOnly }, async () => (await pool.query('select * from audit_log order by created_at desc limit 200')).rows);
app.setErrorHandler((err, req, reply) => { req.log.error(err); reply.code(500).send({ error: 'Internal server error' }); });
const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: '0.0.0.0' });
for (const sig of ['SIGINT', 'SIGTERM'])
    process.on(sig, async () => { await app.close(); await pool.end(); process.exit(0); });
