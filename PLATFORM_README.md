# FC Pro League platform

This workspace contains a league table site, a play-coins match centre, a separate admin command center, a Fastify API, and shared validation/odds logic. It uses a dedicated PostgreSQL database configured only through `DATABASE_URL`. It does not reuse Supabase auth, tables, or the legacy Reaper's Bet database.

## Archive findings and visual direction

`For gemini.zip` contains three mobile screenshots of the “FC Pro League” football site. The visual cues are electric violet navigation, white content surfaces, navy typography, large crests, and colored table zone markers. Matchday selection is prominent. The new tournament site follows that direction while fitting smaller screens.

`reapers-bet.zip` matches the vanilla JavaScript/Supabase source files at the repository root. The legacy schema centers on `players`, `matches`, `profiles`, `bets`, and a coin `ledger`. Migrations 001–011 add admin settings/logs, expanded betting markets and odds, kickoff and approval rules, result corrections, rewards, and finally soft-deleted fixtures and editable knockout brackets/ties. The new platform carries over useful concepts such as results, markets, play balances, settlement, and an audit trail. The competition model uses league teams and matchdays, with no knockout bracket in either public navigation.

## Workspace

- `packages/shared`: domain types, Zod input schemas, recency-weighted last-five odds, and unit tests.
- `apps/api`: Fastify REST API, PostgreSQL migrations, account-token play balances, bet slips, grading, admin auth, odds, and audit/snapshot operations.
- `apps/tournament-web`: five public sections (Rankings, Matchdays, Stats, News, Teams) and the separate `/admin` command center.
- `apps/betting-web`: responsive fixture markets, form breakdown, player/clean-sheet filters, account balance, interactive accumulator slip, history, and share summary.

## API contracts

Set `VITE_API_BASE` for the frontends. Public routes return JSON directly (not `{data: ...}` wrappers):

| Route | Response shape |
| --- | --- |
| `GET /api/standings?view=overall\|home\|away\|form` | Array of team rows using database-style snake_case, with `mp,w,d,l,gf,ga,gd,pts,last5` added. Each `last5` item has fixture/opponent ids, goals for/against, and `result`. |
| `GET /api/fixtures` | Fixture array with `home_team`, `away_team`, `matchday_number`, fixture ids, status, scores, and kickoff. |
| `GET /api/fixtures/:id/form` | `{home: fixture[], away: fixture[]}` from completed matches. |
| `GET /api/fixtures/:id/odds` | Array with `market,selection,probability,decimal_odds,inputs,overridden,suspended,movement`. If no published prices exist, the API returns current calculated prices. |
| `GET /api/teams`, `GET /api/teams/:id` | Team array; detail is one team with `squad` and `recent_results`. |
| `GET /api/players`, `GET /api/players/:id/stats` | Active player array; detail is `{player,totals,last5}`. |
| `GET /api/stats` | `{goals,assists,goal_assists,clean_sheets,cards,appearances}` arrays of player leaderboard rows. |
| `GET /api/news`, `GET /api/news/:slug` | Published article array; one published article by slug. Admin reads also include drafts. |
| `POST /api/accounts` | Creates a play account and returns `{id,username,display_name,play_balance,token}`. Save `token`; it is returned once. |
| `GET /api/account/me`, `/api/account/bets`, `/api/account/slips` | Require `Authorization: Bearer <account token>`. |
| `POST /api/account/slips` | Require account token and `{stake,selections:[{fixtureId,market,selection}]}`. Response includes combined odds and estimated payout. |

Admin calls require `Authorization: Bearer $ADMIN_TOKEN`. `/api/admin/session` verifies a token without returning it. News create/update/delete, imports, odds config, override/suspend, result entry, snapshots, and exports write audit entries. Admin bulk results use `POST /api/admin/results/dry-run` then `POST /api/admin/results`. A single result entered through `/api/admin/fixtures/:id/settle` also grades accumulator legs.

### Contract extensions added for the frontends

The original Phase 1–2 API had overall-only standings, no player/team detail reads, no player-facing account auth or multi-pick slip, and no odds movement read model. Backwards-compatible extensions add the table view query, read endpoints, account-token routes, accumulator tables/routes, and an `odds_movements` table. Existing routes remain available; fixture/odds retains its direct-array response. The odds response adds `movement: 0` when no movement has been recorded. Admin endpoints added include news update/delete, bet review, odds-config read, result bulk dry-run/import, entity exports, and snapshot list/export/preview/restore.

## Local development

Requires Node 20+ and a **new, dedicated** PostgreSQL database. Do not point `DATABASE_URL` at the old Supabase project.

```powershell
Copy-Item .env.example .env
# Put only the dedicated league database URL in .env.
npm install
npm run db:migrate
npm run db:seed
npm run build
npm run test:shared

# In separate terminals:
npm --workspace @league/api run dev
npm --workspace @league/tournament-web run dev -- --port 5173
npm --workspace @league/betting-web run dev -- --port 5174
```

The migration runner applies numbered SQL files in order and all current DDL is idempotent. The API requires `DATABASE_URL`; it will not start without it. `/health` returns `{ok:true,service:"league-api"}`. `ADMIN_TOKEN` is required for admin routes. `CORS_ORIGINS` is a comma-separated allowlist. Global API rate limiting is 120 requests/minute. Public frontend build vars are `VITE_API_BASE`, `VITE_BETTING_URL`, and `VITE_TOURNAMENT_URL`.

### Local smoke checks

```powershell
npm run build
npm run test:shared
npm run db:migrate
Invoke-RestMethod http://localhost:3000/health
```

After starting the Vite dev servers, open `http://localhost:5173` and `http://localhost:5174`. For production bundle checks, run `npm --workspace @league/tournament-web run preview -- --port 4173` and `npm --workspace @league/betting-web run preview -- --port 4174`, then request each root URL and `/admin` on port 4173.

## Admin command center

Open `/admin` on the tournament site and paste the API's `ADMIN_TOKEN` from the Render dashboard. The browser stores it in local storage for that origin only and sends it as a bearer header.

- **Scores & stats:** Enter one result or paste a result batch. Dry-run previews current and proposed scores before a batch commit.
- **JSON import/export:** Load templates and validate/diff imports for teams, players, matchdays, fixtures, results, and news; download entity JSON or full snapshots.
- **Odds workbench:** Preview recalculation, publish with `?publish=true`, set the league margin, set manual prices, and suspend/unlock markets.
- **Settlement & audit:** Review pending/graded single bets and slips, inspect audit events, and copy a WhatsApp matchday recap.
- **News manager:** Create, edit, publish/unpublish, and delete articles with image URLs and links.
- **Snapshots:** Create/download, import a full snapshot JSON, preview restore, and apply a snapshot. Restore uses conflict-safe upserts; it does not delete records created after the snapshot.

News images are URL-based; binary upload storage is not configured in this deployment.

## Broadcast design system

The tournament site, `/admin` command center, and betting match centre use shared tokens from `packages/shared/theme.css`. The theme sets the FC Pro palette, condensed broadcast headings, Inter interface text, and monospace market figures. App styles layer page-specific layouts on top. Public league pages keep white editorial surfaces and a violet navigation band; admin and betting surfaces use the dark matchday palette with lime action highlights. Both web apps include narrow-screen layouts for 390px viewports.

Build and shared odds test checks:

```powershell
npm run build
npm run test:shared
```

## Odds and settlement

The shared odds engine uses each side's last five completed league matches, weights recent games more heavily, and falls back to priors for short history. Match markets include 1X2, Draw No Bet, Double Chance, totals, BTTS, and clean-sheet outcomes. Player markets include goals, assists, G+A, and shots/cards when stat history exists. `inputs` carries last-five rows and expected-goals values. Manual prices are marked overridden and survive recalculation. Published changes append movement rows.

Accounts start with 1,000 play coins and use an independent opaque account token. An accumulator's stake is deducted once. Slip legs grade as their match results are entered; the slip pays only after all legs resolve. A lost leg leaves the slip lost; a Draw No Bet draw voids that leg. Cash-out is only a frontend estimate, not a backend transaction.

## Render deployment

`render.yaml` defines one API web service, two static sites, and a managed PostgreSQL database named `fc-pro-league-db`. The database name and credentials are dedicated to this platform. The API runs `npm run db:migrate` before starting and uses `/health` as its health check. Static sites rewrite SPA paths to `index.html`.

Blueprint environment values:

| Service | Variables |
| --- | --- |
| API | `DATABASE_URL` (Render Postgres connection string), `ADMIN_TOKEN` (generated 256-bit secret), `CORS_ORIGINS` (both static service origins), `PGSSL=require`, `NODE_ENV=production`, `PORT` (Render supplies this). |
| Tournament static site | `VITE_API_BASE=https://fc-pro-league-api.onrender.com`, `VITE_BETTING_URL=https://fc-pro-league-betting.onrender.com`. |
| Betting static site | `VITE_API_BASE=https://fc-pro-league-api.onrender.com`, `VITE_TOURNAMENT_URL=https://fc-pro-league-tournament.onrender.com`. |

If you rename the Render services or attach custom domains, update those three public URL settings and the API `CORS_ORIGINS` value together. Vite embeds its `VITE_*` values at build time. Keep `ADMIN_TOKEN` on the API only; enter it into `/admin` when needed.

Render Blueprint syntax and SPA rewrite configuration follow the [Render Blueprint reference](https://render.com/docs/blueprint-spec). The API migration command is part of the service start command so it also works on the free web plan, where Render pre-deploy commands are unavailable.

## Legacy import

The importer accepts JSON backups or PostgreSQL data-only `COPY ... FROM stdin` dumps of legacy `players`, `matches`, `profiles`, and `bets`. It never opens a connection to Supabase; it only uses the new app's `DATABASE_URL` and wraps imports in a transaction.

```powershell
$env:LEGACY_DB_URL = 'postgresql://read_only_export_user:password@legacy-host/legacy_db'
pg_dump --data-only --table=public.players --table=public.matches --table=public.profiles --table=public.bets $env:LEGACY_DB_URL --file=legacy-data.sql
npm run import:legacy -- .\legacy-data.sql
# Or:
npm run import:legacy -- C:\path\to\legacy-export.json
```

The legacy tournament used `players` as entrants, so each entrant imports as a team with one roster player. Login credentials are not copied. Legacy markets that do not map to 1X2 are not reconstructed.
