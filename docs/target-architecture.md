# Target architecture (proposal – not approved)

Status: **approved direction; Phase 3 foundation code on branch `nextgen` (14 Dec 2026).** Decided 13 Dec 2026: database **Oracle MySQL HeatWave Always Free** (private endpoint); backend + Redis on an **Oracle Always Free VM** (Docker Compose, same VCN); files in **Oracle Object Storage**. Other hosting choices open (see infrastructure-options.md).

## 1. Shape

```
Next.js (Vercel)  ──HTTPS REST──►  NestJS API (VM, Docker)  ──Prisma──►  MySQL (HeatWave Always Free, private VCN endpoint)
      ▲                                   │  ├── Socket.IO gateway (auth'd rooms)
      └──────── Socket.IO (wss) ──────────┘  ├── Redis ◄── BullMQ worker (OCR, email, WhatsApp, automation)
                                             └── Oracle Object Storage (screenshots, logos, ad videos)
OCR worker ──► OCR engine (current PaddleOCR service on Cloud Run, or Google Cloud Vision – owner decision)
```

Modular monolith: one NestJS app, one worker process sharing the same codebase.

## 2. Repository layout (proposed, inside this repo)

```
apps/web/        Next.js + TypeScript + Tailwind + shadcn/ui
apps/api/        NestJS (modules below) + worker entry point
packages/engine/ TypeScript port of engine.js (pure functions, shared by api and web)
packages/types/  shared DTO / event types
prisma/          schema.prisma + migrations
infrastructure/  docker/, deployment/, monitoring/
docs/
legacy/          current prototype/, demo/, squad-cup-demo-site/, ocr-service/ stay untouched until cutover
```
Difference from the suggested layout: a shared `packages/engine` so the rules exist once (today they live in the browser only and are well tested – 0 errors in play-throughs). An npm workspace (chosen 14 Dec 2026 instead of pnpm: nothing extra to install) keeps frontend and backend independently deployable.

## 3. Backend modules

auth · users · players · teams · tournaments (incl. game + scoring config) · registrations · stages/groups · matches · results · standings · brackets · ocr · notifications (email, WhatsApp, in-app) · complaints · wildcards (invites) · ads/sponsors · audit · analytics · common. Payments: **not built** unless confirmed.

Rule: controllers only map HTTP ↔ DTO; services hold logic; `packages/engine` holds pure scoring/qualification functions.

## 4. Game-agnostic design

Today's Free Fire rules become data:
- `game` (Free Fire, BGMI, Valorant…) with `team_size`, `lobby_size`, `match_type` (battle-royale | head-to-head).
- `scoring_profile` per tournament/stage: placement points array, kill points, win/draw/loss points, tie-break order.
- `format` per stage: `br_groups`, `round_robin`, `single_elim`, `double_elim`, `cs_knockout` (ClashSquad Bo-N); plug-in strategy classes implementing `buildFixtures()`, `qualify()`.
- Existing templates (Standard, Quick, Long, Champion Rush, RBZ, Winter War, TVK) become seed data.

## 5. Critical workflows (server-side)

- **Registration:** transaction + `SELECT … FOR UPDATE` on the tournament row (or atomic `UPDATE … SET filled = filled+1 WHERE filled < capacity`), unique `(tournament_id, team_id)` and unique `(tournament_id, game_uid)` to stop duplicates/over-booking.
- **Results:** submission → `match_submissions` → OCR job (BullMQ, idempotency key = file hash + match) → `ocr_extractions` → validation (reuse `matchName`, `assignTeams`, `validateOcrResult`) → admin approval (auto-approve only if explicitly configured) → `match_results` → standings recomputed from approved results only (never stored as the source of truth; cached table rebuilt in a transaction).
- **Audit:** every admin write goes through one `AuditService`.

## 6. Auth

- Staff and players/captains in one `users` table; argon2id hashes; JWT access (15 min) + rotating refresh token (httpOnly cookie, hashed in DB, revocable).
- RBAC + permissions (see rbac-permissions.md); guards on every route; ownership checks against IDOR.
- Captain login by email or Team ID is kept (owner feature).

## 7. Realtime

Socket.IO namespaces: `/public` (tournament:{id} rooms – standings, match status, announcements) and `/private` (team:{id}, staff). JWT on handshake; server checks membership before joining a room. Redis adapter only when >1 API instance.

## 8. Transition plan (strangler)

Keep the current site live and unchanged. Build the new stack against the **demo** first, reach feature parity, run one full test tournament, then cut over **between tournaments**. See data-migration.md.
