export function economy(app, pool, adminOnly) {
    const opts = { preHandler: adminOnly }, q = async (sql, p = []) => (await pool.query(sql, p)).rows;
    const log = (action, payload) => q("insert into audit_log(actor,action,entity,payload) values('admin',$1,'economy',$2)", [action, JSON.stringify(payload)]);
    app.get('/api/admin/economy', opts, async () => ({ promos: await q('select * from promo_codes order by code'), market: await q('select t.id,t.slug,t.name,m.odds from teams t left join champion_market m on m.team_id=t.id order by t.name'), accounts: await q('select id,username,play_balance,is_suspended from accounts order by username') }));
    app.post('/api/admin/promos', opts, async (req, reply) => { const code = String(req.body?.code ?? '').trim().toUpperCase(), amount = Number(req.body?.amount), uses = Number(req.body?.uses); if (!/^[A-Z0-9_]{3,30}$/.test(code) || !Number.isSafeInteger(amount) || amount < 1 || !Number.isSafeInteger(uses) || uses < 1)
        return reply.code(400).send({ error: 'Enter a code of 3 to 30 letters or numbers, with a whole amount and number of uses' }); await q('insert into promo_codes(code,amount,max_uses) values($1,$2,$3) on conflict(code) do update set amount=$2,max_uses=$3', [code, amount, uses]); await log('save_promo', { code, amount, uses }); return { ok: true }; });
    app.delete('/api/admin/promos/:code', opts, async (req) => { await q('delete from promo_codes where code=$1', [req.params.code]); await log('delete_promo', req.params); return { ok: true }; });
    app.put('/api/admin/champion/:teamId', opts, async (req, reply) => { const odds = Number(req.body?.odds), id = req.params.teamId; if (!req.body?.odds)
        await q('delete from champion_market where team_id=$1', [id]);
    else if (!(odds > 1 && odds <= 1000))
        return reply.code(400).send({ error: 'Odds must be above 1' });
    else
        await q('insert into champion_market values($1,$2) on conflict(team_id) do update set odds=$2', [id, odds]); await log('champion_odds', { id, odds }); return { ok: true }; });
    app.post('/api/admin/champion/settle', opts, async (req, reply) => { try {
        await q('select settle_champion($1)', [String(req.body?.slug ?? '')]);
    }
    catch (e) {
        return reply.code(400).send({ error: e.message });
    } await log('champion_settle', req.body); return { ok: true }; });
    app.post('/api/admin/accounts/:id', opts, async (req, reply) => { const { coins, suspended } = req.body ?? {}, id = req.params.id; if (typeof suspended === 'boolean')
        await q('update accounts set is_suspended=$2 where id=$1', [id, suspended]);
    else {
        const n = Number(coins);
        if (!Number.isSafeInteger(n) || !n)
            return reply.code(400).send({ error: 'Enter a whole number of coins, negative to remove' });
        const done = await q("with a as(update accounts set play_balance=play_balance+$2 where id=$1 and play_balance+$2>=0 returning id) insert into balance_ledger(account_id,amount,reason) select id,$2,'admin_adjust' from a returning id", [id, n]);
        if (!done.length)
            return reply.code(409).send({ error: 'The balance cannot go below zero' });
    } await log('account', { id, coins, suspended }); return { ok: true }; });
}
