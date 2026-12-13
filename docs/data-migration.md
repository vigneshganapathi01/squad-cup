# Data migration plan (Supabase Postgres → MySQL) – draft

1. **Freeze rule:** never migrate during a running tournament. Live is currently pre-tournament (registration open).
2. **Backup:** owner exports a full `pg_dump` from Supabase (owner runs it; I don't use credentials). Keep it read-only; Supabase data is never modified.
3. **Extract:** export each table to JSON/CSV.
4. **Transform (script, tested on the demo DB first):**
   - `settings.data` → `tournaments` + `scoring_profiles`.
   - `teams.players[]` → `player_profiles`, `player_game_accounts`, `team_members`; captain = slot 1.
   - `stages.data` → `stages`, `stage_groups`, `group_teams`.
   - `matches.results` → `match_results`, `match_player_results`; `result_status` kept.
   - `team_secrets.pass_hash` (bcrypt) → `users.password_hash` (verify bcrypt, rehash to argon2id on next login); **drop `pass_enc`**.
   - Staff: Supabase Auth hashes are not exported → staff get a reset link at cutover.
   - Timestamps → UTC `DATETIME(3)`. IDs preserved.
5. **Load** into an empty staging MySQL with Prisma migrations applied.
6. **Reconcile:** row counts per entity; recompute standings in new stack and compare with `engine.js` output for every stage; spot-check 10 teams + all approved matches.
7. **Cutover:** set old site read-only (owner flips `regOpen` off), final export, load, DNS/Vercel switch to Next.js.
8. **Rollback:** old Vercel deployment and Supabase stay untouched; rollback = redeploy previous Vercel build. No dual writes.
9. Uploaded files: `ads` bucket objects copied; logos are data URLs inside rows (migrate to Oracle Object Storage, decided 13 Dec 2026: `ads` and `team-logos` buckets).
