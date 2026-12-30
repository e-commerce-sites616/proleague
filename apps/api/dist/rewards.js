import { randomInt } from 'node:crypto';
const TODAY = "(now() at time zone 'Africa/Lagos')::date";
export function rewards(app, pool, auth) {
    app.post('/api/account/cancel/:kind/:id', { preHandler: auth }, async (req, reply) => {
        const { kind, id } = req.params, slip = kind === 'slip', table = slip ? 'bet_slips' : 'bets';
        const c = await pool.connect();
        const fail = async (error) => { await c.query('rollback'); return reply.code(409).send({ error }); };
        try {
            await c.query('begin');
<<<<<<< HEAD
            const bet = (await c.query(`select * from ${table} where id=$1 and account_id=$2 and status='pending' for update`, [id, req.account.id])).rows[0];
=======
            const bet = (await c.query(`select *,placed_at>now()-interval '5 minutes' as free from ${table} where id=$1 and account_id=$2 and status='pending' for update`, [id, req.account.id])).rows[0];
>>>>>>> 796fcd7 (Add booking and rewards features)
            if (!bet)
                return await fail('No pending bet found');
            const locked = await c.query(`select 1 from fixtures where id in(${slip ? 'select fixture_id from bet_slip_legs where slip_id=$1' : 'select fixture_id from bets where id=$1'}) and (status<>'scheduled' or kickoff_at<=now())`, [id]);
            if (locked.rowCount)
                return await fail('A match on this bet is locked');
<<<<<<< HEAD
            await c.query(`update ${table} set status='cancelled',settled_at=now() where id=$1`, [id]);
            await c.query('update accounts set play_balance=play_balance+$2 where id=$1', [req.account.id, bet.stake]);
            await c.query("insert into balance_ledger(account_id,amount,reason,bet_id) values($1,$2,'cancel_refund',$3)", [req.account.id, bet.stake, slip ? null : id]);
            await c.query('commit');
            return { refunded: Number(bet.stake) };
=======
            const soon = (await c.query(`select min(kickoff_at)<=now()+interval '1 hour' as soon from fixtures where id in(${slip ? 'select fixture_id from bet_slip_legs where slip_id=$1' : 'select fixture_id from bets where id=$1'})`, [id])).rows[0].soon;
            const refund = bet.free ? Number(bet.stake) : Math.floor(Number(bet.stake) * (soon ? 0.7 : 0.8));
            await c.query(`update ${table} set status='cancelled',settled_at=now(),cashed_out=$2 where id=$1`, [id, bet.free ? null : refund]);
            await c.query('update accounts set play_balance=play_balance+$2 where id=$1', [req.account.id, refund]);
            await c.query("insert into balance_ledger(account_id,amount,reason,bet_id) values($1,$2,$3,$4)", [req.account.id, refund, bet.free ? 'cancel_refund' : 'cashout', slip ? null : id]);
            await c.query('commit');
            return { refunded: refund, free: bet.free };
>>>>>>> 796fcd7 (Add booking and rewards features)
        }
        catch (e) {
            await c.query('rollback');
            throw e;
        }
        finally {
            c.release();
        }
    });
    app.get('/api/leaderboard', async () => (await pool.query('select display_name,play_balance from accounts where not is_suspended order by play_balance desc,display_name limit 10')).rows);
    app.get('/api/account/rewards', { preHandler: auth }, async (req) => {
        const settled = (await pool.query("select status,settled_at from bets where account_id=$1 and status in('won','lost') union all select status,settled_at from bet_slips where account_id=$1 and status in('won','lost') order by settled_at", [req.account.id])).rows;
        let run = 0, earned = 0, bonus = 0;
        for (const b of settled) {
            run = b.status === 'won' ? run + 1 : 0;
            if (run === 3) {
                earned++;
                run = 0;
            }
        }
        for (let n = 1; n <= earned; n++) {
            const paid = await pool.query("with c as(insert into reward_claims(account_id,kind,day,amount) values($1,$2,date '2000-01-01',150) on conflict do nothing returning amount), l as(insert into balance_ledger(account_id,amount,reason) select $1,amount,'streak_bonus' from c) update accounts set play_balance=play_balance+c.amount from c where id=$1", [req.account.id, `streak:${n}`]);
            if (paid.rowCount)
                bonus += 150;
        }
        const rows = (await pool.query(`select kind,amount,streak,(day=${TODAY}) as today from reward_claims where account_id=$1 and day>=${TODAY}-1`, [req.account.id])).rows;
        const daily = rows.find((r) => r.kind === 'daily' && r.today), spin = rows.find((r) => r.kind === 'spin' && r.today), streak = (daily ?? rows.find((r) => r.kind === 'daily'))?.streak ?? 0;
        return { bonus, run, daily: daily?.amount ?? null, spin: spin?.amount ?? null, streak, next: Math.min(100 + 20 * (daily ? streak - 1 : streak), 200) };
    });
    app.post('/api/account/rewards/:kind', { preHandler: auth }, async (req, reply) => {
        const kind = req.params.kind, id = req.account.id;
        if (!['daily', 'spin', 'promo'].includes(kind))
            return reply.code(404).send({ error: 'Unknown reward' });
        const c = await pool.connect();
        const fail = async (error) => { await c.query('rollback'); return reply.code(409).send({ error }); };
        try {
            await c.query('begin');
            await c.query('select 1 from accounts where id=$1 for update', [id]);
            let amount = 0, streak = 0, key = kind, day = TODAY;
            if (kind === 'daily') {
                streak = ((await c.query(`select streak from reward_claims where account_id=$1 and kind='daily' and day=${TODAY}-1`, [id])).rows[0]?.streak ?? 0) + 1;
                amount = Math.min(100 + 20 * (streak - 1), 200);
            }
            else if (kind === 'spin')
                amount = randomInt(10, 201);
            else {
                const code = String(req.body?.code ?? '').trim().toUpperCase();
                const promo = (await c.query('update promo_codes set uses=uses+1 where code=$1 and uses<max_uses returning amount', [code])).rows[0];
                if (!promo)
                    return await fail('That code is not valid or has been used up');
                amount = promo.amount;
                key = `promo:${code}`;
                day = "date '2000-01-01'";
            }
            const saved = await c.query(`insert into reward_claims(account_id,kind,day,amount,streak) values($1,$2,${day},$3,$4) on conflict do nothing returning 1`, [id, key, amount, streak]);
            if (!saved.rowCount)
                return await fail('You already claimed that');
            await c.query('update accounts set play_balance=play_balance+$2 where id=$1', [id, amount]);
            await c.query('insert into balance_ledger(account_id,amount,reason) values($1,$2,$3)', [id, amount, `reward_${kind}`]);
            await c.query('commit');
            return { amount };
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
