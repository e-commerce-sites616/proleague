import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool } from './db.js';
import { LegacyExportSchema } from '@league/shared';
// Imports JSON or pg_dump data-only COPY output into this app's DATABASE_URL. It never connects to Supabase.
function legacySqlJson(sql) {
    const output = { players: [], matches: [], profiles: [], bets: [] };
    const decode = (s) => s === '\\N' ? null : s.replace(/\\([btnrfv\\])/g, (_m, c) => ({ b: '\b', t: '\t', n: '\n', r: '\r', f: '\f', v: '\v', '\\': '\\' }[c] ?? c));
    const numberFields = new Set(['a', 'b', 'score_a', 'score_b', 'coins', 'stake', 'odds', 'round', 'slot']);
    for (const m of sql.matchAll(/COPY\s+(?:public\.)?"?(players|matches|profiles|bets)"?\s*\(([^)]*)\)\s+FROM\s+stdin;\s*\r?\n([\s\S]*?)\r?\n\\\./gim)) {
        const table = m[1].toLowerCase(), columns = m[2].split(',').map(x => x.trim().replace(/^"|"$/g, '')), body = m[3];
        for (const line of body.split(/\r?\n/)) {
            if (!line)
                continue;
            const values = line.split('\t');
            const row = {};
            columns.forEach((key, i) => { const value = decode(values[i] ?? ''); const numeric = numberFields.has(key) || (key === 'id' && table !== 'profiles'); row[key] = value !== null && numeric && value !== '' ? Number(value) : value; });
            output[table].push(row);
        }
    }
    if (!Object.values(output).some(rows => rows.length))
        throw new Error('SQL input must be a PostgreSQL data-only COPY export of players, matches, profiles, and/or bets.');
    return output;
}
const file = process.argv[2];
if (!file) {
    console.error('Usage: npm run import:legacy -- path/to/legacy-export.json|legacy-data.sql');
    process.exitCode = 2;
}
else
    try {
        const text = await readFile(file, 'utf8'), raw = file.toLowerCase().endsWith('.sql') ? legacySqlJson(text) : JSON.parse(text), parsed = LegacyExportSchema.safeParse(raw);
        if (!parsed.success)
            throw new Error(`Invalid legacy export: ${JSON.stringify(parsed.error.issues)}`);
        const data = parsed.data, c = await pool.connect();
        try {
            await c.query('begin');
            const teams = new Map(), players = new Map(), fixtures = new Map(), accounts = new Map();
            // Reaper's Bet treated each entrant as a tournament side; real-world club text is descriptive only.
            for (const p of data.players ?? []) {
                const name = String(p.name ?? '').trim();
                if (!name)
                    continue;
                const key = String(p.id ?? name), slug = `legacy-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}`;
                const t = await c.query(`insert into teams(name,slug) values($1,$2) on conflict(slug) do update set name=excluded.name returning id`, [name, slug]);
                teams.set(key, t.rows[0].id);
                const q = await c.query(`insert into players(team_id,name) values($1,$2) on conflict(team_id,name) do update set name=excluded.name returning id`, [t.rows[0].id, name]);
                players.set(key, q.rows[0].id);
            }
            const rows = data.matches ?? [], matchdays = new Map();
            for (const m of rows) {
                const date = String(m.kickoff ?? m.play_by ?? m.playBy ?? new Date().toISOString()).slice(0, 10);
                if (!matchdays.has(date)) {
                    const n = matchdays.size + 1, r = await c.query(`insert into matchdays(number,name,starts_at) values($1,$2,$3) on conflict(number) do update set name=excluded.name returning id`, [n, `Imported matchday ${n}`, `${date}T00:00:00Z`]);
                    matchdays.set(date, r.rows[0].id);
                }
            }
            for (let i = 0; i < rows.length; i++) {
                const m = rows[i], a = teams.get(String(m.a)), b = teams.get(String(m.b));
                if (!a || !b || a === b)
                    continue;
                const date = String(m.kickoff ?? m.play_by ?? m.playBy ?? new Date().toISOString()).slice(0, 10), complete = m.status === 'settled' && m.score_a != null && m.score_b != null, r = await c.query(`insert into fixtures(matchday_id,home_team_id,away_team_id,kickoff_at,status,home_goals,away_goals,completed_at) values($1,$2,$3,$4,$5,$6,$7,case when $5='completed' then now() end) returning id`, [matchdays.get(date), a, b, new Date(`${date}T12:00:00Z`), complete ? 'completed' : 'scheduled', complete ? Number(m.score_a) : null, complete ? Number(m.score_b) : null]);
                fixtures.set(String(m.id ?? i), r.rows[0].id);
            }
            for (const p of data.profiles ?? []) {
                const username = String(p.username ?? '').trim().toLowerCase();
                if (!/^[a-z0-9_]{3,30}$/.test(username))
                    continue;
                const r = await c.query(`insert into accounts(username,display_name,play_balance,is_suspended) values($1,$2,$3,$4) on conflict(username) do update set display_name=excluded.display_name returning id`, [username, String(p.display_name ?? username), Math.max(0, Number(p.coins ?? 1000)), Boolean(p.suspended)]);
                accounts.set(String(p.id ?? username), r.rows[0].id);
            }
            let betCount = 0;
            for (const b of data.bets ?? []) {
                const account = accounts.get(String(b.user_id ?? b.userId)), fixture = fixtures.get(String(b.match_id ?? b.matchId));
                if (!account || !fixture)
                    continue;
                const pick = String(b.pick ?? 'd'), r = await c.query(`insert into bets(account_id,fixture_id,market,selection,stake,decimal_odds,status,settled_at) values($1,$2,'1x2',$3,$4,$5,$6,case when $6='pending' then null else now() end) returning id`, [account, fixture, pick === 'a' ? 'home' : pick === 'b' ? 'away' : 'draw', Math.max(1, Number(b.stake ?? 1)), Number(b.odds ?? 1), ['won', 'lost', 'void'].includes(String(b.status)) ? String(b.status) : 'pending']);
                if (b.status === 'pending')
                    await c.query(`insert into balance_ledger(account_id,amount,reason,fixture_id,bet_id) values($1,$2,'legacy_stake',$3,$4)`, [account, -Math.max(1, Number(b.stake ?? 1)), fixture, r.rows[0].id]);
                betCount++;
            }
            await c.query(`insert into audit_log(actor,action,entity,payload) values('legacy-import','import','export',$1)`, [JSON.stringify({ teams: teams.size, players: players.size, fixtures: fixtures.size, accounts: accounts.size, bets: betCount })]);
            await c.query('commit');
            console.log(JSON.stringify({ teams: teams.size, players: players.size, fixtures: fixtures.size, accounts: accounts.size, bets: betCount }));
        }
        catch (e) {
            await c.query('rollback');
            throw e;
        }
        finally {
            c.release();
        }
    }
    catch (e) {
        console.error(e);
        process.exitCode = 1;
    }
    finally {
        await pool.end();
    }
