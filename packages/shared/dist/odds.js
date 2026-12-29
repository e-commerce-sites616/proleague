const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ordered = (matches) => [...matches].filter(m => m.status === 'completed').sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)).slice(0, 5).reverse();
export function teamForm(teamId, matches) {
    return ordered(matches.filter(m => m.homeTeamId === teamId || m.awayTeamId === teamId)).map(m => { const home = m.homeTeamId === teamId; const gf = home ? m.homeGoals : m.awayGoals, ga = home ? m.awayGoals : m.homeGoals; return { matchId: m.id, opponentId: home ? m.awayTeamId : m.homeTeamId, playedAt: m.playedAt, goalsFor: gf, goalsAgainst: ga, result: gf > ga ? 'W' : gf < ga ? 'L' : 'D' }; });
}
function weightedRate(values, prior, priorWeight = 2) { const weights = values.map((_, i) => i + 1); return (values.reduce((s, v, i) => s + v * weights[i], 0) + prior * priorWeight) / (weights.reduce((a, b) => a + b, 0) + priorWeight); }
function poisson(k, lambda) { let f = 1; for (let i = 2; i <= k; i++)
    f *= i; return Math.exp(-lambda) * lambda ** k / f; }
function fair(prob, margin) { return Number((1 / Math.max(.005, prob) * (1 + margin)).toFixed(2)); }
export function calculateMatchOdds(homeId, awayId, matches, margin = .06) {
    const h = teamForm(homeId, matches), a = teamForm(awayId, matches);
    const mean = (xs, prior) => weightedRate(xs, prior);
    const homeAttack = mean(h.map(x => x.goalsFor), 1.45), homeDef = mean(h.map(x => x.goalsAgainst), 1.35), awayAttack = mean(a.map(x => x.goalsFor), 1.35), awayDef = mean(a.map(x => x.goalsAgainst), 1.45);
    const x = clamp((homeAttack + awayDef) / 2 + .18, .15, 4.2), y = clamp((awayAttack + homeDef) / 2 - .08, .15, 4.2);
    let home = 0, draw = 0, away = 0, over = 0, btts = 0, homeCS = 0, awayCS = 0, bothCSNo = 0;
    for (let i = 0; i <= 9; i++)
        for (let j = 0; j <= 9; j++) {
            const p = poisson(i, x) * poisson(j, y);
            if (i > j)
                home += p;
            else if (i === j)
                draw += p;
            else
                away += p;
            if (i + j >= 3)
                over += p;
            if (i > 0 && j > 0)
                btts += p;
            if (j === 0)
                homeCS += p;
            if (i === 0)
                awayCS += p;
            if (i > 0 || j > 0)
                bothCSNo += p;
        }
    const markets = [['1x2', 'home', home], ['1x2', 'draw', draw], ['1x2', 'away', away], ['draw_no_bet', 'home', home / (home + away)], ['draw_no_bet', 'away', away / (home + away)], ['double_chance', 'home_or_draw', home + draw], ['double_chance', 'draw_or_away', draw + away], ['double_chance', 'home_or_away', home + away], ['total_goals', 'over_2_5', over], ['total_goals', 'under_2_5', 1 - over], ['btts', 'yes', btts], ['btts', 'no', 1 - btts], ['clean_sheet', 'home_yes', homeCS], ['clean_sheet', 'away_yes', awayCS], ['clean_sheet', 'both_no', bothCSNo]];
    return markets.map(([market, selection, probability]) => ({ market, selection, probability: Number(probability.toFixed(4)), odds: fair(probability, margin), inputs: { homeLast5: h, awayLast5: a, expectedGoals: { home: Number(x.toFixed(2)), away: Number(y.toFixed(2)) }, margin, prior: { goalsFor: 1.45, goalsAgainst: 1.35 } } }));
}
export function calculatePlayerProps(playerId, history, margin = .08) { const last = [...history].sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)).slice(0, 5).reverse(), rate = (key, fallback) => weightedRate(last.map(m => Number(m[key] ?? 0)), fallback); const result = []; for (const [market, key, prior] of [['anytime_goalscorer', 'goals', .22], ['assist', 'assists', .16], ['goal_or_assist', 'ga', .34], ['shots', 'shots', 1.2], ['cards', 'cards', .18]]) {
    if ((market === 'shots' || market === 'cards') && !last.some(m => m[key] !== undefined))
        continue;
    const lambda = key === 'ga' ? rate('goals', .22) + rate('assists', .16) : rate(key, prior), probability = key === 'ga' || key === 'goals' || key === 'assists' ? 1 - Math.exp(-lambda) : clamp(lambda / 3, .05, .88);
    result.push({ market, selection: 'yes', probability: Number(probability.toFixed(4)), odds: fair(probability, margin), inputs: { playerId, last5: last, lambda: Number(lambda.toFixed(3)), prior } });
} return result; }
