# Migration progress

| Phase | Status | Date | Notes |
|---|---|---|---|
| 1 – Audit | **Done, awaiting owner review** | 13 Dec 2026 | Read-only. Docs: current-architecture, migration-risks, infrastructure-options, target-architecture, database-design, rbac-permissions, data-migration, api-documentation, deployment-guide, testing-strategy |
| 2 – Target design | In progress | 14 Dec 2026 | schema.prisma written with the foundation |
| 3 – Foundation | **Code done, moved to Postgres; tested on a local throwaway Postgres** | 14 Dec 2026 | Branch `nextgen`, nothing committed. Waiting for the owner to run `infrastructure/database/supabase-arena.sql` on Supabase `squad-cup` (docs/supabase-setup.md) |
| 4 – Feature migration | Not started | | |
| 5 – Data migration | Not started | | |
| 6 – Testing & deploy | Not started | | |

## Owner decisions log
| Date | Decision | Notes |
|---|---|---|
| 13 Dec 2026 | **Database host: Oracle MySQL HeatWave Always Free** (MySQL.Free shape, 50 GB storage, 50 GB backup, home region) | Not provisioned yet. Applies to dev/staging now; production use to be confirmed before go-live (free shape, no SLA). Consequence: the NestJS backend must run inside the same Oracle VCN (HeatWave has a private endpoint only), so the backend host is most likely an Oracle VM. |
| 13 Dec 2026 | **Backend host: Oracle Always Free VM** running NestJS API + Socket.IO + BullMQ worker + **Redis**, all in Docker Compose, in the same VCN as HeatWave | Not provisioned yet. Redis lives on the same VM (private, no public port). Vercel ruled out for the backend (can't reach the private DB, no persistent sockets or workers, Hobby plan is non-commercial). Next.js frontend stays on Vercel; OCR stays on Cloud Run for now. Fallback if Oracle reclaims or cuts the free VM: a small paid Oracle VM, same setup. |
| 13 Dec 2026 | **File storage: Oracle Object Storage** (same region as the VM and HeatWave) | Not provisioned yet. Holds match screenshots, team logos, ad images/videos and MySQL backup dumps. Buckets private; files reach users through short-lived signed links made by the API. Free allowance (about 20 GB total – check Oracle's page before relying on it). Existing Supabase `ads` files and logo data copied over during data migration. |
| 14 Dec 2026 | **OCR engine: keep PaddleOCR** (Cloud Run, Google Cloud) behind a swappable `OcrEngine` interface | Google Cloud Vision can be compared on the same screenshots before go-live. |
| 14 Dec 2026 | **Logins: captain login only** (captain email or Team ID + password); staff log in separately | Player accounts can be added later; schema keeps `team_members` so it is possible. |
| 14 Dec 2026 | **Database changed: Supabase Postgres, existing project `squad-cup`, own schema `arena`** (replaces Oracle MySQL HeatWave) | Owner's choice. Live site data in `public` is never read or changed. `anon`/`authenticated` have no access to `arena`; RLS on every table; the API logs in as role `arena_app` (arena only) through the session pooler with TLS verification. Free-plan space (about 500 MB) is shared with the live site. Backend hosting is still open (Oracle VM was planned). |
| 14 Dec 2026 | **Local development database: PGlite** (real Postgres inside Node, `npm run db:local`) built from `supabase-arena.sql`; **OCR connected to the new API** | No install, no Docker. Browser → API (`POST /admin/tournaments/:id/ocr/extract`, permission `ocr.run`, PNG/JPG/WebP checked by first bytes, 10 MB, nothing stored) → OCR service with a shared `X-OCR-Key` (the old Supabase-token check stays for the live site). Team/name matching runs in the API with the engine's rules. Publishing to matches waits for the matches step. |
| 14 Dec 2026 | **Dev database: wait for Oracle** – no local Docker MySQL | Code is written and unit-tested now; anything needing MySQL/Redis runs once the owner has set up HeatWave + the VM (docs/oracle-setup.md). |
| 14 Dec 2026 | **First build: foundation + registration** | Branch `nextgen`. npm workspaces (no extra tools). Legacy folders untouched. |

## Still open
Production budget, payments, next games, frontend rewrite scope, interim live security fix.

## Phase 3 – what is built (14 Dec 2026, branch `nextgen`, uncommitted)

| Part | Where | State |
|---|---|---|
| npm workspace | `package.json`, `tsconfig.base.json` | Done. npm workspaces instead of pnpm (no extra tool to install). |
| Shared rules engine | `packages/engine` | `engine.js` copied unchanged + TypeScript types. Original tests pass. Full TS rewrite later. |
| Database schema (Postgres, schema `arena`) | `apps/api/prisma/schema.prisma` + `migrations/20261214000000_init` + `infrastructure/database/supabase-arena.sql` | 29 tables, `prisma validate` OK. Tested on a local in-memory Postgres as `arena_app`: tables, security checks, seed, health, registration, duplicate checks, login. Not run on Supabase yet. |
| NestJS API | `apps/api/src` | Auth (staff + captain login, argon2id, 15-min JWT + rotating refresh cookie, lockout, set/reset password links), roles & permissions from the database (tournament-scoped), audit log, tournaments, registration with slots/waitlist (row lock, unique "active" indexes), admin approve/reject/withdraw/promote/restore, Wild Card invites, email outbox, health. |
| Next.js site | `apps/web` | Home, Register, Wild Card invite, Set password, Team login + forgot password, Staff login, My team, Admin (teams + decisions + invites). Violet theme and site fonts. Builds; checked in the browser against a mock API (desktop + phone). |
| Deploy files | `infrastructure/` | API Dockerfile, VM docker-compose (API + Redis + Caddy), Caddyfile, DB users SQL. Docker build not yet tried (Docker was not running). |
| Owner guide | `docs/oracle-setup.md` | Step-by-step Oracle setup. |

**Changes from today's site (on purpose):**
- New teams get a one-time **set-password link** by email instead of a password in the email (fixes S-03: nobody, admins included, can read team passwords).
- Room creators cannot approve results or read player contact details (fixes S-01/S-04 in the new stack).
- Team logo upload is **not** in this round (Object Storage phase); the form has no logo field yet.

**Not built yet (next phases):** BullMQ worker that sends the outbox (Brevo/WhatsApp) and runs OCR jobs, Socket.IO, Object Storage uploads (logos, screenshots, ads), stages/groups/matches/results/standings/brackets, complaints, substitutes, announcements/ads UI, data migration from Supabase, CI.
