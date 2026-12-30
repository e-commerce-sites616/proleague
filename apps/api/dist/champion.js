export function champion(app, pool, auth) {
    app.get('/api/champion', async () => (await pool.query('select m.team_id,m.odds,t.name from champion_market m join teams t on t.id=m.team_id order by m.odds,t.name')).rows);
    app.get('/api/account/champion', { preHandler: auth }, async (req) => (await pool.query('select b.id,b.stake,b.odds,b.status,t.name from champion_bets b join teams t on t.id=b.team_id where b.account_id=$1 order by b.placed_at desc', [req.account.id])).rows);
    app.post('/api/account/champion', { preHandler: auth }, async (req, reply) => {
        const teamId = String(req.body?.teamId ?? ''), stake = Number(req.body?.stake);
        if (!Number.isSafeInteger(stake) || stake < 10)
            return reply.code(400).send({ error: 'Enter a whole stake of at least 10' });
        const c = await pool.connect();
        const fail = async (error) => { await c.query('rollback'); return reply.code(409).send({ error }); };
        try {
            await c.query('begin');
            const m = (await c.query('select odds from champion_market where team_id::text=$1 for share', [teamId])).rows[0];
            if (!m)
                return await fail('The champion market is closed');
            const paid = await c.query('update accounts set play_balance=play_balance-$2 where id=$1 and play_balance>=$2', [req.account.id, stake]);
            if (!paid.rowCount)
                return await fail('Not enough coins');
            await c.query('insert into champion_bets(account_id,team_id,stake,odds) values($1,$2,$3,$4)', [req.account.id, teamId, stake, m.odds]);
            await c.query("insert into balance_ledger(account_id,amount,reason) values($1,$2,'champion_stake')", [req.account.id, -stake]);
            await c.query('commit');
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
}
