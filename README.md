# Justice Arena (Squad Cup)

Two things live in this repository:

| | Folders | State |
|---|---|---|
| **Current site** (live) | `prototype/`, `demo/`, `squad-cup-demo-site/`, `ocr-service/` | Vanilla JS + Supabase. Unchanged by the new stack. |
| **New stack** (in progress) | `apps/web`, `apps/api`, `packages/engine`, `infrastructure/` | Next.js + NestJS + Supabase Postgres (own schema `arena`) + Prisma. Branch `nextgen`. |

Plans and decisions: `docs/` (start with `docs/migration-progress.md`). Owner's Oracle steps: `docs/oracle-setup.md`.

## New stack: commands

Needs Node 20.19+ (24 used).

```bash
npm install                 # all workspaces
npm test                    # engine tests + API tests (no database needed)
npm run typecheck           # TypeScript checks
npm run build               # builds API and website
npm run dev:web             # website on http://localhost:3000 (needs the API for data)
npm run dev:api             # API on http://localhost:4000 (needs apps/api/.env and the database)
npm run dev:preview-api     # until the database is ready: a no-database stand-in on :4000 (public pages + registration, data in memory)
```

Database: Supabase project `squad-cup`, schema `arena` (owner's steps: `docs/supabase-setup.md`).
The owner creates the tables by running `infrastructure/database/supabase-arena.sql` in the Supabase SQL editor
(rebuild it with `node infrastructure/database/build-supabase-sql.mjs` after a schema change). Then:

```bash
npm run db:validate         # check schema.prisma
npm run db:seed -w @justice/api   # games, roles, the draft tournament and the first admin (as arena_app)
```

### Everything on this computer (no Supabase needed)

A real Postgres runs inside Node (PGlite), saved in `apps/api/.local-db/` (git-ignored). It is built from the same
`supabase-arena.sql` the owner runs on Supabase, and the API connects as `arena_app`, so permissions match.

```bash
npm run db:local                                   # terminal 1: local database on 127.0.0.1:55432
npm run db:local:seed -w @justice/api              # once: games, roles, tournament (registration open), local admin
npm run dev:api:local                              # terminal 2: API on :4000 against the local database
ocr-service/run-local-for-api.sh                   # terminal 3: screenshot reader on :8765 (needs ocr-service/.venv)
npm run dev:web                                    # terminal 4: website on :3000
node apps/api/dev/local-admin.mjs                  # local admin login → apps/api/.local-db/admin-login.txt
node apps/api/dev/local-sample-teams.mjs           # optional: the teams of ocr-service/samples/match-b.webp
```

Then sign in at http://localhost:3000/staff/login → **Upload screenshots** → `ocr-service/samples/match-b.webp`.
Delete `apps/api/.local-db/` to start over. The API and the OCR service share a key from `.local-db/ocr-key`.

## Layout

```
apps/api/          NestJS API (Prisma schema in apps/api/prisma)
apps/web/          Next.js website
packages/engine/   Tournament rules shared by both (same engine the current site uses)
infrastructure/    Dockerfile, VM docker-compose + Caddy, Supabase SQL (arena schema + arena_app role)
docs/              Architecture, decisions, risks, setup guides
```

Secrets: never in git. Copy the `.env.example` files and fill them in locally or on the VM.
