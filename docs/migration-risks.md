# Security findings, technical debt and migration risks (Phase 1)

[V] verified · [A] assumption · [R] recommendation. Severity: High / Medium / Low.

## A. Security findings (current app)

| ID | Sev | Finding | Evidence | Recommended action |
|---|---|---|---|---|
| S-01 | High | **Room-creator staff can write official results directly.** RLS `matches_staff for all using is_staff()` lets any `room` user upsert `matches.results` and `result_status='approved'` through REST, bypassing the "Submit to admin" UI. | `schema.sql` l.132, `app.js` l.2235 | Short term: split policy so only admins may set `result_status='approved'` (trigger or column check). Target: server-side result workflow. |
| S-02 | High | **Business rules run only in the browser.** Standings, qualification, group draws, bracket progression are computed by the admin's browser and written as jsonb; the DB cannot validate them. A buggy or tampered admin client can write any state. | `engine.js`, `cloud.js doSync` | Move rules to the server (target NestJS services); keep `engine.js` logic as the reference implementation. |
| S-03 | Med | **Reversible team passwords.** `team_secrets.pass_enc` stores a pgp-encrypted copy readable by admins (`admin_team_passwords`). Anyone with admin access or the Vault key can read every team password. | `admin-passwords.sql` | Target: hash only; admins reset, never read. |
| S-04 | Med | **Room staff read all player PII** (mobiles, emails, UIDs) because `teams_staff_read` is `is_staff()`. | `schema.sql` l.127 | Least-privilege view for room staff. |
| S-05 | Med | **Whole-table diff sync with deletes.** `doSync` deletes teams missing from the admin's in-memory copy. A stale tab or a second admin can delete or overwrite rows (last write wins, no version check). | `cloud.js` l.114–141 | Target: per-action API calls with optimistic locking. |
| S-06 | Med | Real players' names and screenshots are public on GitHub (`ocr-service/samples/`). | `git ls-files` | Remove and, if needed, rewrite history (owner decision). |
| S-07 | Low | Rate limiting relies on `client_ip()` from request headers inside Postgres. | `security-fixes.sql` | Target: rate limits at the API gateway. |
| S-08 | Low | Supabase anon key in `config.js` – **by design public**; safe only while RLS stays correct. | `config.js` | Keep; never put the service-role key in frontend. |
| S-09 | Low | `ads` bucket is public read (intended). Video MIME/size limits rely on bucket config. | `ads.sql` | OK; add server-side validation in target. |

Positive findings [V]: RLS on every table; anon sees 0 rows of private tables; OpenAPI hidden; CSP strict with no inline script; supabase-js pinned with SRI; team passwords bcrypt-hashed; login lockout and rate limits; OCR service checks staff JWT; Vault used for Brevo / WhatsApp / password keys; no secrets in git.

## B. Technical debt

| ID | Debt | Impact |
|---|---|---|
| D-01 | Three hand-copied web folders (`prototype/`, `demo/`, `squad-cup-demo-site/`) | Drift (demo site already differs); every fix done 3 times |
| D-02 | `app.js` ~3,000 lines, string templates, one global state | Hard to test or split |
| D-03 | Core data in `jsonb` (stage groups, players, results, settings) | No foreign keys, no constraints on results, hard to query/report |
| D-04 | SQL files are cumulative patches re-defining the same functions (`register_team` defined 4+ times); no migration tracking; file headers ("NOT applied") wrong on live | Unknown real state of live DB |
| D-05 | Game rules hard-coded for Free Fire (12-team lobbies, `[12,9,8,…]` points, ClashSquad) | Blocks BGMI / Valorant |
| D-06 | Single tournament per database (settings row id = 1) | No multi-tournament support |
| D-07 | Manual deploys, no CI, only engine unit tests | Regressions caught by hand |
| D-08 | Handoff docs out of date (git hash, deploy dates) | Confusion for new sessions |

## C. Migration risks

| ID | Sev | Risk | Mitigation |
|---|---|---|---|
| R-01 | High | **Postgres → MySQL**: jsonb, partial unique indexes (`teams_name_active … where status not in …`), `security definer` functions, triggers, sequences, `timestamptz`, Vault, `pg_net`, pgcrypto, Realtime all have no direct MySQL equivalent. All ~40 SQL functions must be rewritten as NestJS services. | Treat DB logic as business requirements; port with tests; use generated columns / app checks for partial uniques. |
| R-02 | High | **Auth migration**: staff use Supabase Auth (GoTrue bcrypt hashes in `auth.users`, not exportable without service access); team logins use our own bcrypt hashes (portable). | Staff: force password reset at cutover (small number). Teams: copy bcrypt hashes (bcrypt is portable); drop `pass_enc`. |
| R-03 | High | **Rewrite scope**: target stack replaces 100% of frontend and backend. Risk of losing behaviour (Wild Card invites, templates, OCR matching rules, WhatsApp limits, complaint flow). | Feature-by-feature parity checklist (see data-migration.md); port `engine.js` first with its tests. |
| R-04 | High | **Timing**: Justice Cup Season 2 registration is open on live now. Migrating mid-tournament is unsafe. | Freeze: no cutover during a running tournament; run new stack on the demo first. |
| R-05 | Med | jsonb results/players must be normalised (match_results, match_participants, team_members). Bad historical data may fail new constraints. | Dry-run transform + reconciliation report before cutover. |
| R-06 | Med | Realtime: Supabase Realtime replaced by Socket.IO needs a persistent server – not possible on Vercel Functions. | Host NestJS on a VM/container service. |
| R-07 | Med | **OCR engine change**: brief says "retain Google Cloud Vision", but the app uses PaddleOCR with tuned parsing (118/118 kills on samples). Switching to Vision means re-tuning `parser.py` logic and adds per-image cost. | Decision needed: keep PaddleOCR service as-is behind the new OCR module (recommended), or evaluate Vision side-by-side. |
| R-08 | Med | Email/WhatsApp move from `pg_net` in SQL to backend jobs; Meta template approvals and Brevo sender settings must stay valid. | Port as BullMQ jobs; reuse same templates. |
| R-09 | Med | Remote MySQL + free tiers may change (Oracle Always Free A1 limits reportedly cut in 2026). | Budget a paid fallback; automated backups off-box. |
| R-10 | Low | Team-Wild-Card invite tokens and team session tokens in flight at cutover become invalid. | Cut over between tournaments; re-issue. |
