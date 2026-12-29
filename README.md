# Reapers Bet setup (Windows 11)

Play coins only.

## Database
1. Supabase > Authentication > Providers > Email: turn **Confirm email** off.
2. SQL Editor, new empty project: run `schema.sql`, `seed.sql`, then `migration_001.sql` to `migration_011.sql` in order. On your live project, only run migrations you haven't run.
3. Open the site and create the account `Yxngcreed`. Do this before sharing the link.
4. Run:

```sql
update profiles set is_admin = true, display_name = 'Yxngcreed 🌟',
  player_id = (select id from players where name = 'YXNGCREED')
where username = 'yxngcreed';
```

## Run locally
In the project folder, in PowerShell: `py -m http.server 8000` (needs Python), then open http://localhost:8000.

## Deploy
Go to https://app.netlify.com/drop and drag the folder in.

## Link another player to an account
```sql
update profiles set player_id = (select id from players where name = 'HACK')
where username = 'their_username';
```
Do this **before** they bet, so own-match blocking and match rewards apply.

## Reset a password
In the SQL Editor:
```sql
update auth.users set encrypted_password = crypt('NewPass123', gen_salt('bf'))
where email = 'their_username@example.com';
```

## Updating the live site to this version
1. On the current site: Admin > Dashboard > **Download backup**.
2. Supabase > SQL Editor: run `migration_011.sql` once.
3. Then upload this folder to Netlify. Run the SQL first, or the new site will not work properly.
4. Open Admin > **Bracket** and check the matches are in the right places. Tap one to move or change it.

## Admin dashboard
Sign in as an admin and open the **Admin** tab. The first admin is set with the SQL in step 4 of the database setup.

- **To do**: results to enter, ties needing penalties, the next round, new accounts, missing kick-off times.
- **Matches**: enter or correct a score, set the kick-off, lock betting, change odds, delete.
- **Bracket**: tap any box to set players and dates, swap positions, empty it, or decide who goes through.
- **Players**: add, rename, disqualify, reinstate.
- **People**: approve, coins, link a player, suspend, make admin.
- **More**: tournament winner, announcements, promo codes, settings, backup, log.

## Deleting and disqualifying
Deleting a match refunds every bet on it. If it was already finished, winnings and match rewards are taken back
(a balance never goes below zero). Accumulators carry on without the deleted match. Deleted matches are hidden
but kept in the database, so coin history still adds up.

Disqualifying a player lets you send the opponent through, put someone else in their place, or delete their
unplayed match. Bets on them to win the tournament are refunded. Reinstating does not bring back refunded bets.

## Two-legged ties
Each leg is bet on and settled separately. Leg 2 betting opens once leg 1 is settled. If the aggregate is level,
the tie appears under Admin > To do for the penalty winner. No away goals. A level single match (such as the final) works the same way.

## Kick-off times and approval
Betting closes at the kick-off time; without one it closes at 11:59pm. New accounts need approval before they can bet.

The `test_001.sql` to `test_006.sql` files were written for earlier versions and may fail now. `test_011.sql` covers this update.
