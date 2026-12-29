# Reapers Bet setup (Windows 11)

Play coins only.

## Database
1. Supabase > Authentication > Providers > Email: turn **Confirm email** off.
2. SQL Editor, new empty project: run `schema.sql`, `seed.sql`, then `migration_001.sql` to `migration_006.sql` in order. On your live project, only run migrations you haven't run.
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
