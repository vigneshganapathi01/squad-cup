# Infrastructure options – remote MySQL and backend hosting

Status: **Decided 13 Dec 2026 (owner's choice): database = Oracle MySQL HeatWave Always Free; backend + Redis = Oracle Always Free VM; file storage = Oracle Object Storage.** Other items still open. Nothing has been provisioned.

## 0. Decided setup (database)
- One `MySQL.Free` DB system in the tenancy's **home region** (pick the region carefully at sign-up – it cannot be changed; Mumbai `ap-mumbai-1` or Hyderabad `ap-hyderabad-1` are closest to players).
- Private endpoint in a VCN private subnet; **no public IP, no public 3306**. The backend VM sits in the same VCN; admin access only through the OCI Bastion service or an SSH tunnel via the VM.
- TLS required (`REQUIRE SSL` on the app user).
- Users: `admin` (owner only, kept out of the app), `app_user` (DML on the app schema), `migrate_user` (DDL, used only by Prisma migrations in CI/release).
- Separate schemas `esports_dev` and `esports_staging` on the one free DB system (only one free DB system per tenancy). Production: separate DB system – to be decided before go-live.
- Automatic daily backups (included) + a weekly `mysqldump` copied off to Object Storage; restore test before go-live.
- Prisma: `DATABASE_URL="mysql://APP_USER:APP_PASSWORD@<private-endpoint-ip>:3306/esports_dev?sslaccept=strict"` from environment only.
- Local development: developers reach the dev schema through an SSH tunnel to the VM (no local MySQL install).

## 0b. Decided setup (backend + Redis)
- One Oracle **Always Free VM** (Ampere A1 Arm, e.g. 2 OCPU / 12 GB if that is the current free allowance) in the **same region and VCN** as HeatWave.
- Docker Compose on the VM runs: `api` (NestJS REST + Socket.IO), `worker` (BullMQ: OCR jobs, email, WhatsApp, automation), `redis` (bound to the Docker network only, password set, no public port), and a reverse proxy (Caddy) for HTTPS.
- Public ports: **only 80/443** (and SSH 22 limited to the owner's IP or OCI Bastion). 3306 and 6379 never public.
- Secrets in a `.env` on the VM (not in git); the owner sets them.
- Keep the VM busy enough not to look idle (a running API + worker normally is); add an uptime check.
- Fallback: a small paid Oracle VM (a few $/month) with the same Compose file – no code change.
- Next.js frontend on Vercel; OCR (PaddleOCR) stays on Cloud Run until the OCR engine decision.

## 0c. Decided setup (file storage)
- **Oracle Object Storage**, same home region as the VM and HeatWave. Always Free gives about 20 GB in total (check Oracle's current page before relying on it); paid use beyond that is a few cents per GB.
- Buckets, all **private** (no public buckets):
  - `match-shots` – result screenshots (staff only);
  - `complaints` – complaint screenshots (staff + the team that filed it);
  - `team-logos` – logos (read through the API/CDN link);
  - `ads` – ad images and videos;
  - `db-backups` – weekly `mysqldump` files (no app access; lifecycle rule deletes old ones).
- Uploads: the browser asks the API for a short-lived **pre-authenticated upload link** (PAR) after the API checks role, file type and size; the API never streams big files itself.
- Downloads: the API returns short-lived signed links; public items (logos, ads) can get longer-lived links or a cache in front.
- The VM reaches Object Storage through a **service gateway** in the VCN (no internet hop) and an instance principal / dynamic group, so no storage keys are stored on the VM.
- Lifecycle rules: old match screenshots can move to Archive tier after the season.
- Migration: copy the Supabase `ads` bucket objects; turn the logo data URLs stored in rows into files.


/search on 13 Dec 2026; Estimate = my estimate, check the provider page before buying.

## 1. MySQL hosting comparison

| Criteria | Opt 1: Self-hosted MySQL 8.4 on Oracle Cloud VM (Docker) | Opt 2a: Oracle MySQL HeatWave Always Free | Opt 2b: Paid managed MySQL (DigitalOcean / Aiven / AWS RDS / Cloud SQL) |
|---|---|---|---|
| Initial cost | Free (Always Free VM) – card needed at sign-up | Free – one DB system per tenancy, home region only (Verified) | Aiven Developer ~$5/mo; DigitalOcean ~$15/mo single node (Verified via comparison sites); RDS/Cloud SQL ~$15–30/mo (Estimate) |
| Monthly after free | $0 while within Always Free; paid A1/E4 shapes if limits change | $0; paid HeatWave shapes are much more (Estimate) | Same as above, grows with size |
| Management | You patch OS, MySQL, backups, monitoring | Managed by Oracle | Managed |
| Storage | Up to 200 GB block storage total in Always Free (Verified, docs) | **50 GB fixed** + 50 GB backup (Verified) | Plan-based (8 GB Aiven dev, 10–30 GB DO) |
| Performance | Arm A1: Always Free **reportedly reduced in 2026 to 2 OCPU / 12 GB** (InfoQ; not confirmed by Oracle) – plenty for this app | `MySQL.Free` shape, small; fine for low traffic | 1 vCPU / 1–2 GB entry plans |
| Backups | You build them (mysqldump/xtrabackup → Object Storage), you test restores | Automatic backups included | Automatic, point-in-time on most |
| Security | You manage firewall, TLS, users; keep 3306 private | Private endpoint inside OCI VCN only – backend must run in the same VCN (secondary source, verify) | Private networking / trusted sources / TLS built in |
| Scalability | Manual (resize VM) | Fixed free shape; upgrade = paid | Click-to-resize, read replicas |
| Maintenance | High | Low | Low |
| Production fit | OK for a small esports site if backups are tested; single point of failure | Good for dev/staging; production-risky on a free shape with no SLA | Best reliability; costs money |
| Risks | Oracle idle reclaim (instances idle 7 days can be stopped – 2023 policy); free-limit changes disable A1 instances | Free shape limits; tied to OCI | Monthly bill |

**Recommendation [R]:**
- **Dev + staging:** Oracle MySQL HeatWave Always Free (managed backups, $0), with the NestJS backend + Redis on an Oracle Always Free VM **in the same VCN** (private connection, no public 3306).
- **Production:** decide closer to go-live. Either (a) the same Oracle setup if traffic stays small and you accept no SLA, or (b) a paid managed MySQL (~$5–15/mo) in or near Mumbai. Keep Prisma `DATABASE_URL` provider-independent so the move is a config change + data copy.

Alternative if you want zero Oracle dependence: Aiven Developer MySQL ($5/mo) + backend on a small paid VM.

## 2. Can one VM run NestJS + Redis + BullMQ worker + MySQL?

Yes for development and low traffic: an Arm VM with 2 OCPU / 12 GB is enough. Trade-offs: one machine failure takes down everything; MySQL and OCR/image jobs compete for RAM; backups must leave the VM. Recommended split: MySQL managed (HeatWave free), app + Redis + worker on the VM.

Note: the current OCR (PaddleOCR) needs ~4 GB RAM and 2 CPUs per job; it stays on Cloud Run (scales to zero) rather than on the VM.

## 3. Why not Vercel for the NestJS backend

- Vercel Functions are request/response with time limits; they cannot hold **persistent Socket.IO connections**.
- BullMQ workers need a **long-running process** connected to Redis – not a function model.
- Cold starts + many short DB connections fit MySQL poorly without a pooler.
So: **Next.js frontend on Vercel**, **NestJS API + Socket.IO + BullMQ worker on a VM/container host**.

## 4. Decisions needed from the owner

1. ~~Database host for dev/staging~~ – **decided: HeatWave Always Free.**
2. Database host for production and monthly budget.
3. ~~Backend host~~ – **decided: Oracle Always Free VM, Docker Compose** (fallback small paid VM).
4. ~~Redis location~~ – **decided: same VM, Docker, private only.**
5. ~~File storage~~ – **decided: Oracle Object Storage**, private buckets, signed links.
6. OCR engine (keep PaddleOCR on Cloud Run vs Google Cloud Vision).

## Sources
- Oracle Always Free resources: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- Oracle HeatWave Always Free blog: https://blogs.oracle.com/mysql/introducing-heatwave-always-free
- InfoQ on 2026 A1 limits: https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/
- Aiven MySQL free tier retired: https://aiven.io/free-mysql-database
- Managed MySQL price comparison: https://dev.to/octave_nkurunziza_afb0512/managed-mysql-hosting-compared-prices-and-backups-in-2026-1899
