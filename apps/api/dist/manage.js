// Edit/delete routes and score-correction support.
const pay = async (c, account, amount, reason, fixture, bet = null) => { if (!amount)
    return; await c.query('update accounts set play_balance=play_balance+$2 where id=$1', [account, amount]); await c.query('insert into balance_ledger(account_id,amount,reason,fixture_id,bet_id) values($1,$2,$3,$4,$5)', [account, amount, reason, fixture, bet]); };
/** Take back everything already paid for this fixture so it can be graded again. Runs inside the caller's transaction. */
export async function reopen(c, fixtureId) {
    const bets = (await c.query("select * from bets where fixture_id=$1 and status not in('pending','cancelled') for update", [fixtureId])).rows;
    for (const b of bets) {
        const paid = Number((await c.query("select coalesce(sum(amount),0) n from balance_ledger where bet_id=$1 and reason in('bet_payout','void_refund','resettle_reversal')", [b.id])).rows[0].n);
        await pay(c, b.account_id, -paid, 'resettle_reversal', fixtureId, b.id);
        await c.query("update bets set status='pending',settled_at=null where id=$1", [b.id]);
    }
    const slips = (await c.query('select * from bet_slips where id in(select slip_id from bet_slip_legs where fixture_id=$1) for update', [fixtureId])).rows;
    for (const s of slips)
        if (s.status === 'won' || s.status === 'void') {
            await pay(c, s.account_id, -Number(s.potential_payout), 'resettle_reversal', fixtureId);
        }
    await c.query("update bet_slips set status='pending',settled_at=null where status<>'cancelled' and id in(select slip_id from bet_slip_legs where fixture_id=$1)", [fixtureId]);
    await c.query("update bet_slip_legs set status='pending',settled_at=null where fixture_id=$1 and status<>'pending'", [fixtureId]);
}
async function cancel(c, id) {
    for (const b of (await c.query("select * from bets where fixture_id=$1 and status='pending' for update", [id])).rows) {
        await c.query("update bets set status='void',settled_at=now() where id=$1", [b.id]);
        await pay(c, b.account_id, Number(b.stake), 'void_refund', id, b.id);
    }
    const slips = (await c.query("update bet_slip_legs set status='void',settled_at=now() where fixture_id=$1 and status='pending' returning slip_id", [id])).rows;
    for (const sid of new Set(slips.map((x) => x.slip_id))) {
        const s = (await c.query("select * from bet_slips where id=$1 and status='pending' for update", [sid])).rows[0];
        if (!s)
            continue;
        const legs = (await c.query('select status,decimal_odds from bet_slip_legs where slip_id=$1', [sid])).rows;
        if (legs.some((l) => l.status === 'pending'))
            continue;
        const lost = legs.some((l) => l.status === 'lost'), allVoid = legs.every((l) => l.status === 'void');
        const amount = lost ? 0 : allVoid ? Number(s.stake) : Math.floor(Number(s.stake) * legs.filter((l) => l.status === 'won').reduce((n, l) => n * Number(l.decimal_odds), 1));
        await c.query('update bet_slips set status=$2,settled_at=now(),potential_payout=case when $3::bigint>0 then $3::bigint else potential_payout end where id=$1', [sid, lost ? 'lost' : allVoid ? 'void' : 'won', amount]);
        await pay(c, s.account_id, amount, 'slip_payout', null);
    }
}
export function manage(app, pool, adminOnly) {
    const opts = { preHandler: adminOnly };
    const log = (action, entity, id, data = {}) => pool.query('insert into audit_log(actor,action,entity,entity_id,payload) values($1,$2,$3,$4,$5)', ['admin', action, entity, id, JSON.stringify(data)]);
    const columns = { teams: { name: 'name', shortName: 'short_name', crestUrl: 'crest_url', primaryColor: 'primary_color', secondaryColor: 'secondary_color' }, players: { name: 'name', teamId: 'team_id' }, fixtures: { kickoffAt: 'kickoff_at' } };
    for (const table of Object.keys(columns))
        app.patch(`/api/admin/${table}/:id`, opts, async (req, reply) => { const set = Object.entries(req.body ?? {}).filter(([k]) => columns[table][k]); if (!set.length || set.some(([k, v]) => k === 'name' && !String(v).trim()))
            return reply.code(400).send({ error: 'Enter a value to save' }); const r = await pool.query(`update ${table} set ${set.map(([k], i) => `${columns[table][k]}=$${i + 2}`).join(',')} where id=$1 returning id`, [req.params.id, ...set.map(([, v]) => v || null)]); if (!r.rowCount)
            return reply.code(404).send({ error: 'Not found' }); await log('update', table, req.params.id, req.body); return { ok: true }; });
    app.delete('/api/admin/teams/:id', opts, async (req, reply) => { const used = await pool.query('select 1 from fixtures where home_team_id=$1 or away_team_id=$1 union all select 1 from players where team_id=$1 limit 1', [req.params.id]); if (used.rowCount)
        return reply.code(409).send({ error: 'This team still has players or fixtures. Move or delete them first.' }); await pool.query('delete from teams where id=$1', [req.params.id]); await log('delete', 'team', req.params.id); return { ok: true }; });
    app.delete('/api/admin/players/:id', opts, async (req) => { try {
        await pool.query('delete from players where id=$1', [req.params.id]);
    }
    catch (e) {
        if (e.code !== '23503')
            throw e;
        await pool.query('update players set active=false where id=$1', [req.params.id]);
    } await log('delete', 'player', req.params.id); return { ok: true }; });
    app.delete('/api/admin/fixtures/:id', opts, async (req, reply) => {
        const id = req.params.id, c = await pool.connect();
        try {
            await c.query('begin');
            const f = (await c.query('select status from fixtures where id=$1 for update', [id])).rows[0];
            if (!f || f.status === 'completed') {
                await c.query('rollback');
                return reply.code(409).send({ error: 'Played matches can’t be deleted. Correct the score instead.' });
            }
            await cancel(c, id);
            const used = await c.query('select 1 from bets where fixture_id=$1 union all select 1 from bet_slip_legs where fixture_id=$1 union all select 1 from balance_ledger where fixture_id=$1 limit 1', [id]);
            await c.query(used.rowCount ? "update fixtures set status='cancelled' where id=$1" : 'delete from fixtures where id=$1', [id]);
            await c.query('commit');
            await log('delete', 'fixture', id);
            return { ok: true };
        }
        catch (e) {
            await c.query('rollback');
            throw e;
        }
        finally {
            c.release();
        }
    });
    app.get('/api/admin/fixtures/:id/stats', opts, async (req) => (await pool.query('select player_id,goals,assists,yellow_cards,red_cards from player_match_stats where fixture_id=$1', [req.params.id])).rows);
}
