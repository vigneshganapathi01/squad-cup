# Go live: justicearena.org on the new stack

How the pieces fit:

```
Browser ─► www.justicearena.org (Vercel project "squad-cup", the Next.js site)
              └─ /api/*  is forwarded to ─► Cloud Run "justice-api" (Mumbai, asia-south1)
                                               └─► Supabase "squad-cup", schema "arena", role arena_app
```

The site and the API share one address (`/api`), so the login cookie stays on justicearena.org.
Nothing here touches the old site's tables (schema `public`).

Already done by Claude: the API image
(`asia-south1-docker.pkg.dev/don-justice-ocr/justice/api`), and the image store `justice`.

---

## Your steps (passwords and keys stay with you)

Run the commands in a terminal on this computer, from the `free-fire-template` folder.

### 1. Create the database tables (Supabase SQL editor)

1. Open `infrastructure/database/supabase-arena.sql`.
2. Replace `CHANGE_ME_ARENA_APP_PASSWORD` (one place) with a new long password: 32+ letters and digits.
   Save it in your password manager. **Don't save the file with the password in it.**
3. Paste the whole file into Supabase → project **squad-cup** → SQL editor → Run.
4. The last result row must show **true** in every column (the security checks).

### 2. Save the database address as a Google secret

In Supabase → **Connect** → **Session pooler**, note the host (it looks like
`aws-0-ap-south-1.pooler.supabase.com`). Then run this; it asks for the host and the password without
showing or saving them:

```bash
read -r "HOST?Pooler host: " && read -rs "PW?arena_app password: " && echo && printf 'postgresql://arena_app.ltovogzztttbjrhgojhc:%s@%s:5432/postgres' "$PW" "$HOST" | gcloud secrets create arena-database-url --data-file=- --project don-justice-ocr; unset PW HOST
```

### 3. Create the login signing key (random, never shown)

```bash
openssl rand -hex 48 | tr -d '\n' | gcloud secrets create arena-jwt-secret --data-file=- --project don-justice-ocr
```

### 4. Save Supabase's certificate

Supabase → Project Settings → Database → **SSL Configuration** → Download certificate
(`prod-ca-2021.crt`, in Downloads). It is public, not a secret; it lets the API check it really talks to Supabase.

```bash
gcloud secrets create arena-db-ca --data-file="$HOME/Downloads/prod-ca-2021.crt" --project don-justice-ocr
```

Then tell Claude "done". Claude gives the API access to the 3 secrets and deploys it.

### 5. After the API is up: create your admin login

Claude will ask you to run this (it prints a one-time link to set your password; open it in the browser):

```bash
cd apps/api && npm run build && DATABASE_URL="$(gcloud secrets versions access latest --secret arena-database-url --project don-justice-ocr)" DB_SSL_MODE=verify DB_SSL_CA="$HOME/Downloads/prod-ca-2021.crt" DB_POOL_SIZE=1 SEED_ADMIN_EMAIL="your-gmail@gmail.com" WEB_URL="https://www.justicearena.org" npm run db:seed; cd ../..
```

---

## What the new site can and can't do yet

| Works | Not built yet |
|---|---|
| Public pages, registration with all the checks, team code | Stages, groups, matches, results, standings, bracket |
| Staff login, approving teams, editing the tournament, Wild Card invites | Sending emails (they wait in the `outbox` table; no sender yet) |
| Team login (after a password is set) | So: teams get no "set your password" or "forgot password" email |
| | Screenshot reading (OCR) on the live API (needs the OCR service updated) |

The old site keeps running at https://squad-cup.vercel.app with its own data.

## Undo

The current site lives in `prototype/` and deploys to the same Vercel project. To put it back on justicearena.org:

```bash
cd prototype && npx vercel@latest deploy --prod --yes
```

The Cloud Run service and the `arena` schema can stay; they don't affect the current site.
