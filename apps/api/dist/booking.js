import { randomBytes } from 'node:crypto';
export function booking(app, pool, auth) {
    app.post('/api/account/booking', { preHandler: auth }, async (req, reply) => { const s = req.body?.selections; if (!Array.isArray(s) || !s.length || s.length > 10 || !s.every((x) => [x?.fixtureId, x?.market, x?.selection].every(v => typeof v === 'string' && v.length < 80)))
        return reply.code(400).send({ error: 'Add 1 to 10 picks first' }); const code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase(); await pool.query('insert into booking_codes(code,selections) values($1,$2) on conflict do nothing', [code, JSON.stringify(s.map((x) => ({ fixtureId: x.fixtureId, market: x.market, selection: x.selection })))]); return { code }; });
    app.get('/api/booking/:code', async (req, reply) => { const row = (await pool.query('select selections from booking_codes where code=$1', [String(req.params.code).toUpperCase()])).rows[0]; return row ?? reply.code(404).send({ error: 'No bet found for that booking code' }); });
}
