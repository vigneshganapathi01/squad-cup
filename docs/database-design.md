# Database design

## 1. Current Supabase schema (verified from `prototype/supabase/*.sql`; live table names confirmed by read-only anon checks)

| Table | Key columns | Notes |
|---|---|---|
| settings | id=1, data jsonb | One tournament per DB: name, slots, wildCards, regOpen, regCloses, format/template, emails, ads, sponsors |
| staff | user_id uuid → auth.users, role (admin/room), name | |
| teams | id text, code `FF-0001`, name, logo (data URL), entry SLOT/WC, slot_no, status (pending/approved/rejected/waitlist/withdrawn), players **jsonb[4]** (ign, uid, mobile, email), captain_mobile | Partial unique index on lower(name) for active teams; trigger `teams_no_duplicates` blocks same UID/mobile in two active teams |
| stages | id int, data jsonb | groups/pools, teamIds, status, qualify rules, matches per group |
| matches | id text, stage_id → stages, status, results **jsonb** `{teamId:{place,kills,players[],noShow}}`, result_status, screenshots jsonb | |
| match_rooms | match_id, room_id, room_pass | staff only |
| checkins | (match_id, team_id), at | |
| complaints | id, team_id, match_id, reason, shot, status, answer | screenshot data added by `complaint-screenshots.sql` |
| audit_log | id, at, who, action, what | free text |
| notifications | id, key unique, team_id, type, text, status | WhatsApp queue |
| group_links | key, link, invites jsonb | |
| team_secrets | team_id, pass_hash (bcrypt), pass_enc, failed_logins, locked_until, sent_at | no RLS policies → functions only |
| team_sessions | token, team_id, expires_at | |
| email_log, wa_log, rate_limits | logs | |
| wc_invites | token, email, status open/used/revoked, team_id | |
| sub_requests | substitute requests | live: exists |
| public_teams (view) | id, name, logo, entry, slot_no, status | WC teams hidden until published |

Relationships are mostly **inside jsonb** (stage → groups → teamIds; match results → teamIds; players inside teams), so the database does not enforce them.

## 2. Proposed MySQL schema (first cut, for review)

Tables marked ◆ are needed for parity; ◇ are new capability; ✕ deferred.

- **Identity:** ◆ users, ◆ roles, ◆ permissions, ◆ user_roles, ◆ role_permissions, ◆ refresh_tokens, ◆ password_resets
- **Players/teams:** ◆ player_profiles, ◆ player_game_accounts (game_id, game_uid, ign; UNIQUE(game_id, game_uid)), ◆ teams, ◆ team_members (team_id, player_id, slot 1–4, is_captain), ◆ substitute_requests, ◇ team_invitations
- **Tournaments:** ◆ games, ◆ tournaments (game_id, status, capacity, wildcard_slots, reg_opens/closes UTC), ◆ scoring_profiles, ◆ tournament_registrations (UNIQUE(tournament_id, team_id); entry SLOT/WC; status), ◆ wildcard_invites
- **Stages:** ◆ stages (tournament_id, order, format, scoring_profile_id, status), ◆ stage_groups, ◆ group_teams (UNIQUE(stage_id, team_id))
- **Matches:** ◆ matches (stage_id, group_id, game_no, map, status, scheduled_at), ◆ match_rooms, ◆ match_checkins, ◆ match_submissions, ◆ match_results (match_id, team_id, place, kills, no_show; UNIQUE(match_id, team_id)), ◆ match_player_results (slot or substitute, kills, verified)
- **Standings:** ◇ standings_cache (rebuilt from approved results; never the source of truth)
- **Brackets:** ◇ bracket_matches (for single/double elim) – BR stages use stages/groups
- **OCR:** ◆ ocr_jobs (idempotency_key UNIQUE, status, attempts), ◆ ocr_extractions (raw json), ◆ result_verifications
- **Comms:** ◆ notifications, ◆ announcements, ◆ message_log (email/WhatsApp), ◆ complaints, ◆ ads/sponsors
- **Audit:** ◆ audit_logs (actor_id, action, entity, entity_id, before/after JSON, at UTC)
- ✕ payment_transactions, prize_distributions – no current feature

Type mapping highlights: `timestamptz` → `DATETIME(3)` stored UTC; `jsonb` → `JSON` only for raw OCR/config blobs; text IDs kept as `VARCHAR(40)` to preserve existing IDs; partial unique (active team name) → generated column `active_name = IF(status IN ('rejected','withdrawn'), NULL, LOWER(name))` + UNIQUE.

Full `schema.prisma` will be written in Phase 2 after approval.
