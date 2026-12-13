# Supabase setup for the new system: what the owner does

Decision (14 Dec 2026): the new system uses the **existing Supabase project `squad-cup`** (ref `ltovogzztttbjrhgojhc`,
Mumbai) instead of Oracle MySQL. Its tables live in a **separate schema called `arena`**.

What this means for the live site:
- The live site keeps using the `public` schema.
- The new tables never touch the live teams, matches or logins.

How the new tables are locked down:
- The site's public keys (`anon`, `authenticated`) have **no access** to `arena`.
- The new API logs in as its **own role, `arena_app`**. That role can only read and write `arena`.

You run every step yourself. Claude never sees or types your passwords. Time needed: about 20 minutes.

## 1. Create the tables (SQL editor)
1. Open Supabase → project **squad-cup** → **SQL Editor** → **New query**.
2. Open `infrastructure/database/supabase-arena.sql` from this repository and paste the **whole file** into the editor.
3. Find `CHANGE_ME_ARENA_APP_PASSWORD` (one place, near the end) and replace it with a new password:
   - long and random, 32+ characters;
   - **letters and digits only**, so it is safe inside a connection address;
   - save it in your password manager.
4. Click **Run**.
   - The whole file runs as one transaction: if anything fails, nothing is kept.
5. Check the last result row. **Every column must say `true`**:
   - `all_29_tables`
   - `anon_has_no_access`
   - `logged_in_users_have_no_access`
   - `api_role_can_write_arena`
   - `api_role_has_no_other_tables`
   - `rls_on_everywhere`
6. Close the query tab **without saving it**: it holds the password. If Supabase saved it automatically, delete it from the list on the left.

Claude tested this file before handing it over:
- on a throwaway local Postgres (in memory), with stand-in `anon` and `authenticated` roles;
- all six checks were true;
- a pretend live table in `public` stayed unchanged;
- the API then ran against it as `arena_app`.

## 2. Keep `arena` private
Supabase → **Project Settings → Data API → Exposed schemas**: make sure **`arena` is NOT in the list**. Leave the list as it is.

## 3. Connection address for the API
1. Supabase → **Connect** (top bar) → **Session pooler**. Copy the host, for example `aws-0-ap-south-1.pooler.supabase.com`, and the port, **5432**.
2. The API's user name is `arena_app.ltovogzztttbjrhgojhc`: the role name, a dot, then the project ref.
3. The address is:
   `postgresql://arena_app.ltovogzztttbjrhgojhc:<the password from step 1>@<pooler host>:5432/postgres`

Use the **session** pooler (port 5432), not the transaction pooler (6543). The API keeps a small pool of long-lived connections.

## 4. Certificate (so the API checks it is really talking to Supabase)
1. Supabase → **Database settings → SSL Configuration → Download certificate**.
2. Save it **outside the repository**, for example `~/.config/justice/supabase-ca.crt`.

## 5. The API's settings file
1. Copy `apps/api/.env.example` to `apps/api/.env`. Git ignores this file; never commit it.
2. Fill in:
   - `DATABASE_URL`: the address from step 3;
   - `DB_SSL_MODE=verify` and `DB_SSL_CA=/Users/<you>/.config/justice/supabase-ca.crt`;
   - `JWT_ACCESS_SECRET`: run `openssl rand -hex 32` in Terminal and paste the result;
   - `SEED_ADMIN_EMAIL`: your admin email.

## 6. First run (in your own Terminal, so the one-time link is shown only to you)
```bash
cd free-fire-template
npm install
npm run build -w @justice/api
npm run db:seed -w @justice/api     # adds games, roles and the draft tournament; prints YOUR one-time set-password link
npm run dev:api                     # API on http://localhost:4000
npm run dev:web                     # website on http://localhost:3000 (stop the preview API first)
```

1. Open the printed link, set your admin password, and sign in at **http://localhost:3000/staff/login**.
2. The seeded tournament starts as a **draft**, so the public pages don't show it yet. Opening registration happens from the admin side; tell Claude when you are signed in.

## 7. After it is done
- Tell Claude "done". Claude then:
  - re-runs the security checks (`prototype/SECURITY-AUDIT.md`), following the rule after any database change;
  - tests the API against Supabase with you.
- **Space:** the free plan has about 500 MB for the whole project, shared with the live site. The new tables start almost empty. Watch **Reports → Database size** before importing old seasons.
- **Later table changes** come as new SQL files that you run the same way.

## Undo (only if you want to remove the new system's tables)
```sql
drop schema arena cascade;
drop role arena_app;
```
This removes only the new tables and the API role. It never touches the live site's data.
