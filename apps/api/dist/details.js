const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function problem(d) {
    if (!obj(d))
        return 'The JSON must be an object { … }';
    for (const [k, v] of Object.entries(d.stats ?? {}))
        if (!Array.isArray(v) || v.length !== 2 || !v.every(n => Number.isFinite(n) && n >= 0))
            return `stats.${k} must be [home, away] numbers`;
    for (const s of ['home', 'away']) {
        const t = d[s];
        if (!t)
            continue;
        if (t.formation && (!/^\d(-\d){1,4}$/.test(t.formation) || t.formation.split('-').reduce((a, n) => a + Number(n), 0) !== 10))
            return `${s}.formation must add up to 10, like 4-3-3`;
        if (t.players && (!Array.isArray(t.players) || t.players.length > 11 || !t.players.every((p) => typeof p === 'string')))
            return `${s}.players must be up to 11 names, goalkeeper first`;
    }
    if (d.squad && (!Array.isArray(d.squad) || !d.squad.every((p) => typeof p === 'string')))
        return 'squad must be a list of names';
    if (d.motm && (typeof d.motm.name !== 'string' || (d.motm.rating != null && !(d.motm.rating >= 0 && d.motm.rating <= 10))))
        return 'motm needs a name, and a rating from 0 to 10';
    return null;
}
export function details(app, pool, adminOnly) {
    app.get('/api/details/:key', async (req) => (await pool.query('select data from details where key=$1', [req.params.key])).rows[0]?.data ?? {});
    app.put('/api/admin/details/:key', { preHandler: adminOnly }, async (req, reply) => { const error = !/^(fixture|team):[\w-]+$/.test(req.params.key) ? 'Unknown record' : problem(req.body); if (error)
        return reply.code(400).send({ error }); await pool.query('insert into details(key,data) values($1,$2) on conflict(key) do update set data=$2,updated_at=now()', [req.params.key, JSON.stringify(req.body)]); return { ok: true }; });
}
