# Current architecture (Phase 1 audit)

Audit date: 13 Dec 2026. Read-only audit; no application file, database, Vercel or cloud setting was changed.

Legend: **[V]** verified in code or by a read-only check · **[A]** assumption · **[R]** recommendation.

## 1. Summary

Squad Cup / Justice Cup is a **static single-page app** (vanilla JS, no framework, no build step) hosted on Vercel, talking **directly from the browser** to Supabase (Postgres + Auth + Realtime + Storage) through the public anon key. All tournament rules (groups, qualifiers, points, standings, brackets, OCR matching) run **in the browser** (`engine.js`). Security is enforced only by Postgres Row-Level Security (RLS) and `security definer` SQL functions. OCR is a separate **Python FastAPI + PaddleOCR** service on Google Cloud Run (not Google Cloud Vision).

```
Browser (index.html + app.js/engine.js/cloud.js/ocr.js/ui.js)
   │  supabase-js 2.45.4 (jsdelivr, SRI pinned)
   ├──► Supabase REST (PostgREST)  ── tables guarded by RLS
   ├──► Supabase RPC  ── ~40 security-definer functions (team login, register, WhatsApp, email…)
   ├──► Supabase Auth ── staff only (email + password)
   ├──► Supabase Realtime ── 'live' channel, postgres_changes on public schema → full reload
   ├──► Supabase Storage ── 'ads' bucket (public read, admin write)
   └──► OCR service (Cloud Run, FastAPI/PaddleOCR) ── Bearer staff token checked against Supabase
Postgres side-effects: pg_net → Brevo (email), Meta WhatsApp Cloud API; secrets in Supabase Vault.
```

## 2. Technology actually in use [V]

| Area | Technology | Evidence |
|---|---|---|
| Frontend | HTML, CSS (`app.css` ~210 KB, `elite.css` demo only), vanilla JS | `prototype/index.html`, `app.js` (2,950 lines) |
| Rules engine | Plain JS module `E` | `prototype/engine.js` (608 lines) + `engine.test.js` (passes) |
| Data access | supabase-js from CDN | `index.html` line 39, `cloud.js` |
| Database | Supabase Postgres 15-style, heavy `jsonb` | `prototype/supabase/*.sql` |
| Auth (staff) | Supabase Auth email/password, `staff` table with role `admin`/`room` | `cloud.js` `signIn`, `loadRole` |
| Auth (teams) | **Custom**: bcrypt hash in `team_secrets`, random session token in `team_sessions` | `email-login.sql`, `team-accounts.sql` |
| Storage | Supabase Storage bucket `ads` (videos) | `ads.sql`, `cloud.js uploadAd` |
| Email | Brevo via `pg_net` from SQL, key in Vault | `email-login.sql`, `admin-passwords.sql` |
| WhatsApp | Meta Cloud API via `pg_net`, secrets in Vault | `whatsapp.sql` |
| OCR | FastAPI + PaddleOCR 3.2 + OpenCV on Cloud Run (`squad-ocr`, asia-south1) | `ocr-service/app.py`, `deploy-cloudrun.sh`; `/health` → 200 |
| Hosting | Vercel static, Framework preset "Other", no build, no functions | `vercel project inspect squad-cup`, no `api/` folder |
| **Not used** | Google Cloud Vision API, Vercel Functions, any Node backend, Supabase Edge Functions | grep found no `vision`/`googleapis` client, no `api/` |

## 3. Repository and deploy folders [V]

| Folder | Purpose | Vercel project |
|---|---|---|
| `prototype/` | Production code, live DB `ltovogzztttbjrhgojhc` | `squad-cup` (last prod deploy ~20 h before audit) |
| `demo/` | Offline copy, data in localStorage | `squad-cup-test` |
| `squad-cup-demo-site/` | Online demo, DB `vjecknrmvfnqdnqcgmts`, new "elite" UI | `squad-cup-demo` |
| `ocr-service/` | Python OCR service + Dockerfile + Cloud Run script | Cloud Run |

The three web folders are **hand-copied duplicates** of the same code (≈300 KB `app.js` each). The demo site's `app.js` (324 KB) and `app.css` now differ from `prototype/` because of the Dec UI redesign.

Git: `main` at `f2cd8de` on GitHub; 9 modified files + 1 untracked are uncommitted in the working copy (UI work). `SESSION-HANDOFF.md` still says `91c575f` – it is out of date.

## 4. Frontend architecture [V]

- Single global state object `S` (settings, teams, stages, matches, rooms, checkins, complaints, notes, links, invites, log).
- Hash router in `render()`; ~25 routes: `#/`, `#/overview`, `#/schedule`, `#/groups`, `#/leaderboard`, `#/bracket`, `#/info`, `#/register`, `#/my-team`, `#/match/<id>`, `#/wildcard/<token>`, `#/registered/<id>`, `#/staff`, `#/room`, `#/admin`, `#/admin/{teams,team/<id>,stages,results,ocr,complaints,wildcards,whatsapp,ads,log,settings}`.
- Views are string templates; actions are `data-act` attributes handled in one big switch.
- In-page `confirmed()` / `askText()` dialogs (no native confirm/prompt). CSP forbids inline scripts.
- Offline mode: if `config.js` has no Supabase URL, everything persists in localStorage.

## 5. Backend / API architecture [V]

There is **no application server**. "Backend" = Postgres:

1. **Diff-sync writes** (`cloud.js doSync`): the admin browser keeps a snapshot, compares it with `S`, then `insert/upsert/delete` whole rows (teams, stages, matches, rooms, checkins, notifications, invites, group links, audit log). Stage data (groups, team IDs, status) and match results are `jsonb` blobs.
2. **RPC functions** for everything a non-staff user may do: `register_team(_wa)`, `register_wildcard(_wa)`, `team_login/logout`, `team_reset_password`, `team_change_password`, `team_dashboard`, `team_checkin`, `team_update_squad`, `team_request_sub`, `raise_complaint`, `wc_invite_info`; and admin helpers `admin_send_logins`, `admin_set_password`, `admin_team_passwords`, `admin_email_log`, `admin_wa_*`, `admin_decide_sub`, `admin_send_wc_invite`, `admin_reset`.
3. **Realtime**: one channel listens to every change in `public`, then reloads everything after 1.5 s.

## 6. Live database state (read-only anon checks) [V]

- Tables reachable by name: settings, stages, matches, public_teams (view), teams, staff, match_rooms, checkins, complaints, audit_log, notifications, team_secrets, team_sessions, wc_invites, email_log, rate_limits, **sub_requests, wa_log**, group_links. The last two mean `team-accounts.sql` and `whatsapp.sql` **have been applied on live**, even though their header comments say "NOT applied".
- Anon sees 1 settings row and **0 rows** in stages / matches / public_teams; private tables return 0 rows (RLS working). Live is in pre-tournament state: name "Squad Cup", 252 slots, registration open.
- OpenAPI schema is hidden from anon (good). Storage bucket list needs auth (good).
- Could **not** verify: real team count, staff rows, functions list, RLS policy text on live, storage buckets on live (needs a staff/service login, which I must not use).

## 7. OCR workflow [V]

Admin → Upload screenshots → browser posts 1–2 images to `POST /extract` with the staff JWT → service validates the JWT against Supabase Auth + `staff` table → PaddleOCR (PP-OCRv5 server, Tamil fallback model) → `parser.py` builds ranks/players/kills → JSON back to the browser → `ocr.js` + `E.assignTeams` / `E.matchName` match against registrations → admin reviews in one table → `E.validateOcrResult` → publish writes `matches.results` with `source:'ocr'`, `resultStatus:'approved'`. Screenshots are **not stored** (only file names). The service never writes to the DB.

## 8. Vercel [V]

- 3 projects, all static ("Other" preset, output `.`), no environment variables on `squad-cup`, no build command, no serverless functions.
- Security headers via `vercel.json`: strict CSP (`connect-src` Supabase + OCR URL), `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`.
- Deploys are manual (`npx vercel deploy --prod`), not connected to GitHub.

## 9. Open questions recorded

1. Which tournaments/games are actually planned next? (Only Free Fire BR + ClashSquad exist in code.)
2. Should individual player accounts exist, or stay team-captain logins?
3. Is Google Cloud Vision a hard requirement, or is the current PaddleOCR service acceptable? (See migration-risks.md R-07.)
4. Payments: no code exists. Required?
