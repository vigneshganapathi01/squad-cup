# Deployment guide

## Current (verified)
- Web: manual `npx vercel@latest deploy --prod --yes` inside `prototype/` (squad-cup), `demo/` (squad-cup-test) or `squad-cup-demo-site/` (squad-cup-demo). Static, no build, no env vars; headers in each `vercel.json`.
- DB changes: owner pastes `supabase/*.sql` into the Supabase SQL editor.
- OCR: `ocr-service/deploy-cloudrun.sh <gcp-project>` → Cloud Run `squad-ocr` (asia-south1, 2 CPU / 4 GiB, min 0, max 2).
- Keep-alive: Cloud Scheduler job reads one settings row daily.
- No CI, no automated backups beyond Supabase's plan defaults.

## Target (draft)
- Database: Oracle MySQL HeatWave Always Free (decided 13 Dec 2026), private endpoint; the API VM must be in the same Oracle VCN. Migrations run from the VM/CI over the private network.
- Next.js on Vercel (Git-connected, preview deploys per PR).
- NestJS API + Socket.IO + BullMQ worker + Redis via Docker Compose on the **Oracle Always Free VM** (decided 13 Dec 2026; same VCN as HeatWave; only 80/443 public, behind Caddy), deployed by GitHub Actions (build image → push → ssh pull/restart).
- Prisma migrations run as a release step; nightly MySQL backups to Oracle Object Storage (`db-backups` bucket); monthly restore test.
- Rollback: previous image tag / previous Vercel deployment.

## Phase 3 files (not deployed anywhere)
- `infrastructure/docker/api.Dockerfile` – API image (build from repo root).
- `infrastructure/deployment/docker-compose.yml` + `Caddyfile` + `.env.example` – API, Redis (private, password, AOF) and Caddy (HTTPS) on the Oracle VM.
- `infrastructure/database/create-users.sql` – owner runs it once on HeatWave.
- Web: Vercel project pointing at `apps/web` with `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_TOURNAMENT_SLUG`. Put the API on a sub-domain of the site (e.g. `api.<domain>`) so the refresh cookie stays same-site.
- Owner steps: `docs/oracle-setup.md`.
