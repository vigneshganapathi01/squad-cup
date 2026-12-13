-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "arena";

-- CreateEnum
CREATE TYPE "arena"."SubjectType" AS ENUM ('STAFF', 'TEAM');

-- CreateEnum
CREATE TYPE "arena"."ActionTokenKind" AS ENUM ('SET_PASSWORD', 'RESET_PASSWORD');

-- CreateEnum
CREATE TYPE "arena"."MatchType" AS ENUM ('BATTLE_ROYALE', 'HEAD_TO_HEAD');

-- CreateEnum
CREATE TYPE "arena"."TournamentStatus" AS ENUM ('DRAFT', 'REGISTRATION', 'RUNNING', 'FINISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "arena"."TeamEntry" AS ENUM ('SLOT', 'WILDCARD');

-- CreateEnum
CREATE TYPE "arena"."TeamStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WAITLIST', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "arena"."InviteStatus" AS ENUM ('OPEN', 'USED', 'REVOKED');

-- CreateEnum
CREATE TYPE "arena"."RequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "arena"."StageFormat" AS ENUM ('BR_GROUPS', 'ROUND_ROBIN', 'SINGLE_ELIM', 'DOUBLE_ELIM', 'CS_KNOCKOUT');

-- CreateEnum
CREATE TYPE "arena"."StageStatus" AS ENUM ('PLANNED', 'LIVE', 'DONE');

-- CreateEnum
CREATE TYPE "arena"."MatchStatus" AS ENUM ('SCHEDULED', 'CHECKIN', 'LIVE', 'DONE', 'SKIPPED');

-- CreateEnum
CREATE TYPE "arena"."ResultStatus" AS ENUM ('NONE', 'SUBMITTED', 'APPROVED', 'REJECTED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "arena"."SubmissionStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "arena"."JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "arena"."Channel" AS ENUM ('EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "arena"."OutboxStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "arena"."ComplaintStatus" AS ENUM ('OPEN', 'ANSWERED', 'CLOSED');

-- CreateTable
CREATE TABLE "arena"."users" (
    "id" CHAR(36) NOT NULL,
    "email" VARCHAR(191) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "password_hash" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_logins" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."roles" (
    "id" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(255),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."permissions" (
    "id" VARCHAR(60) NOT NULL,
    "description" VARCHAR(255) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."user_roles" (
    "user_id" CHAR(36) NOT NULL,
    "role_id" VARCHAR(40) NOT NULL,
    "tournament_id" VARCHAR(40),
    "id" SERIAL NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."role_permissions" (
    "role_id" VARCHAR(40) NOT NULL,
    "permission_id" VARCHAR(60) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "arena"."refresh_tokens" (
    "id" CHAR(36) NOT NULL,
    "subject_type" "arena"."SubjectType" NOT NULL,
    "user_id" CHAR(36),
    "team_id" VARCHAR(40),
    "token_hash" CHAR(64) NOT NULL,
    "family_id" CHAR(36) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by" CHAR(36),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."action_tokens" (
    "id" CHAR(36) NOT NULL,
    "kind" "arena"."ActionTokenKind" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "user_id" CHAR(36),
    "team_id" VARCHAR(40),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."games" (
    "id" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "team_size" INTEGER NOT NULL,
    "max_subs" INTEGER NOT NULL DEFAULT 1,
    "lobby_size" INTEGER NOT NULL,
    "match_type" "arena"."MatchType" NOT NULL,
    "uid_pattern" VARCHAR(120) NOT NULL,
    "uid_label" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."scoring_profiles" (
    "id" CHAR(36) NOT NULL,
    "game_id" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "placement_points" JSONB NOT NULL,
    "points_per_kill" INTEGER NOT NULL DEFAULT 1,
    "win_points" INTEGER NOT NULL DEFAULT 0,
    "draw_points" INTEGER NOT NULL DEFAULT 0,
    "tie_breaks" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scoring_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."tournaments" (
    "id" VARCHAR(40) NOT NULL,
    "game_id" VARCHAR(40) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "organiser" VARCHAR(120),
    "status" "arena"."TournamentStatus" NOT NULL DEFAULT 'DRAFT',
    "capacity" INTEGER NOT NULL,
    "wildcard_slots" INTEGER NOT NULL DEFAULT 0,
    "reg_open" BOOLEAN NOT NULL DEFAULT false,
    "reg_opens_at" TIMESTAMPTZ(3),
    "reg_closes_at" TIMESTAMPTZ(3),
    "starts_at" TIMESTAMPTZ(3),
    "code_prefix" VARCHAR(8) NOT NULL DEFAULT 'FF',
    "next_team_no" INTEGER NOT NULL DEFAULT 1,
    "scoring_profile_id" CHAR(36),
    "format_config" JSONB,
    "prize_pool" VARCHAR(80),
    "rules" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."teams" (
    "id" VARCHAR(40) NOT NULL,
    "tournament_id" VARCHAR(40) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(30) NOT NULL,
    "active_name" VARCHAR(30),
    "logo_key" VARCHAR(255),
    "entry" "arena"."TeamEntry" NOT NULL DEFAULT 'SLOT',
    "status" "arena"."TeamStatus" NOT NULL DEFAULT 'PENDING',
    "slot_no" INTEGER,
    "active_slot_no" INTEGER,
    "source" VARCHAR(20) NOT NULL DEFAULT 'form',
    "login_email" VARCHAR(191) NOT NULL,
    "active_login_email" VARCHAR(191),
    "password_hash" VARCHAR(255),
    "failed_logins" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."team_members" (
    "id" CHAR(36) NOT NULL,
    "team_id" VARCHAR(40) NOT NULL,
    "tournament_id" VARCHAR(40) NOT NULL,
    "slot" INTEGER NOT NULL,
    "is_captain" BOOLEAN NOT NULL DEFAULT false,
    "is_sub" BOOLEAN NOT NULL DEFAULT false,
    "ign" VARCHAR(20) NOT NULL,
    "game_uid" VARCHAR(20) NOT NULL,
    "mobile" VARCHAR(15) NOT NULL,
    "email" VARCHAR(191),
    "active_tournament_id" VARCHAR(40),
    "active_ign" VARCHAR(20),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."wildcard_invites" (
    "id" CHAR(36) NOT NULL,
    "tournament_id" VARCHAR(40) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "label" VARCHAR(80),
    "email" VARCHAR(191),
    "status" "arena"."InviteStatus" NOT NULL DEFAULT 'OPEN',
    "team_id" VARCHAR(40),
    "created_by_id" CHAR(36),
    "emailed_at" TIMESTAMPTZ(3),
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wildcard_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."substitute_requests" (
    "id" CHAR(36) NOT NULL,
    "team_id" VARCHAR(40) NOT NULL,
    "slot" INTEGER NOT NULL,
    "ign" VARCHAR(20) NOT NULL,
    "game_uid" VARCHAR(20) NOT NULL,
    "mobile" VARCHAR(15) NOT NULL,
    "email" VARCHAR(191),
    "reason" VARCHAR(255),
    "status" "arena"."RequestStatus" NOT NULL DEFAULT 'PENDING',
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "substitute_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."stages" (
    "id" CHAR(36) NOT NULL,
    "tournament_id" VARCHAR(40) NOT NULL,
    "order" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "format" "arena"."StageFormat" NOT NULL DEFAULT 'BR_GROUPS',
    "status" "arena"."StageStatus" NOT NULL DEFAULT 'PLANNED',
    "is_final" BOOLEAN NOT NULL DEFAULT false,
    "matches_per_group" INTEGER NOT NULL DEFAULT 6,
    "best_of" INTEGER,
    "qualify_top" INTEGER,
    "wildcards_join" INTEGER NOT NULL DEFAULT 0,
    "scoring_profile_id" CHAR(36),
    "config" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."stage_groups" (
    "id" CHAR(36) NOT NULL,
    "stage_id" CHAR(36) NOT NULL,
    "label" VARCHAR(20) NOT NULL,

    CONSTRAINT "stage_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."group_teams" (
    "group_id" CHAR(36) NOT NULL,
    "stage_id" CHAR(36) NOT NULL,
    "team_id" VARCHAR(40) NOT NULL,
    "seed" INTEGER,

    CONSTRAINT "group_teams_pkey" PRIMARY KEY ("group_id","team_id")
);

-- CreateTable
CREATE TABLE "arena"."matches" (
    "id" CHAR(36) NOT NULL,
    "stage_id" CHAR(36) NOT NULL,
    "group_id" CHAR(36),
    "game_no" INTEGER NOT NULL,
    "map" VARCHAR(40),
    "status" "arena"."MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "result_status" "arena"."ResultStatus" NOT NULL DEFAULT 'NONE',
    "scheduled_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "approved_by_id" CHAR(36),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."match_rooms" (
    "match_id" CHAR(36) NOT NULL,
    "room_id" VARCHAR(40) NOT NULL,
    "room_password" VARCHAR(40) NOT NULL,
    "released_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "match_rooms_pkey" PRIMARY KEY ("match_id")
);

-- CreateTable
CREATE TABLE "arena"."match_checkins" (
    "match_id" CHAR(36) NOT NULL,
    "team_id" VARCHAR(40) NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_checkins_pkey" PRIMARY KEY ("match_id","team_id")
);

-- CreateTable
CREATE TABLE "arena"."match_submissions" (
    "id" CHAR(36) NOT NULL,
    "match_id" CHAR(36) NOT NULL,
    "team_id" VARCHAR(40),
    "submitted_by" CHAR(36),
    "status" "arena"."SubmissionStatus" NOT NULL DEFAULT 'RECEIVED',
    "screenshots" JSONB NOT NULL,
    "draft" JSONB,
    "reviewed_by_id" CHAR(36),
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."match_results" (
    "id" CHAR(36) NOT NULL,
    "match_id" CHAR(36) NOT NULL,
    "team_id" VARCHAR(40) NOT NULL,
    "place" INTEGER,
    "kills" INTEGER NOT NULL DEFAULT 0,
    "rounds" INTEGER,
    "no_show" BOOLEAN NOT NULL DEFAULT false,
    "source" VARCHAR(20) NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."match_player_results" (
    "id" CHAR(36) NOT NULL,
    "match_result_id" CHAR(36) NOT NULL,
    "member_id" CHAR(36),
    "sub_name" VARCHAR(40),
    "kills" INTEGER NOT NULL DEFAULT 0,
    "ocr_text" VARCHAR(80),
    "ocr_confidence" DOUBLE PRECISION,
    "verified" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "match_player_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."ocr_jobs" (
    "id" CHAR(36) NOT NULL,
    "idempotency_key" CHAR(64) NOT NULL,
    "match_id" CHAR(36) NOT NULL,
    "submission_id" CHAR(36),
    "engine" VARCHAR(30) NOT NULL DEFAULT 'paddleocr',
    "status" "arena"."JobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(500),
    "raw_output" JSONB,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "ocr_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."message_outbox" (
    "id" CHAR(36) NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "channel" "arena"."Channel" NOT NULL,
    "to_address" VARCHAR(191) NOT NULL,
    "template" VARCHAR(60) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "arena"."OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(500),
    "provider_id" VARCHAR(120),
    "send_after" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."announcements" (
    "id" CHAR(36) NOT NULL,
    "tournament_id" VARCHAR(40) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."complaints" (
    "id" CHAR(36) NOT NULL,
    "tournament_id" VARCHAR(40) NOT NULL,
    "team_id" VARCHAR(40) NOT NULL,
    "match_id" CHAR(36),
    "reason" VARCHAR(1000) NOT NULL,
    "screenshot_key" VARCHAR(255),
    "status" "arena"."ComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "answer" VARCHAR(1000),
    "answered_by_id" CHAR(36),
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."ads" (
    "id" CHAR(36) NOT NULL,
    "tournament_id" VARCHAR(40),
    "sponsor" VARCHAR(80),
    "message" VARCHAR(300),
    "media_key" VARCHAR(255),
    "media_type" VARCHAR(20),
    "link_url" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena"."audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_type" VARCHAR(10) NOT NULL,
    "actor_id" VARCHAR(40),
    "action" VARCHAR(60) NOT NULL,
    "entity" VARCHAR(40),
    "entity_id" VARCHAR(40),
    "summary" VARCHAR(255),
    "before" JSONB,
    "after" JSONB,
    "ip" VARCHAR(45),

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "arena"."users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_tournament_id_key" ON "arena"."user_roles"("user_id", "role_id", "tournament_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "arena"."refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "arena"."refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "arena"."refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_team_id_idx" ON "arena"."refresh_tokens"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "action_tokens_token_hash_key" ON "arena"."action_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "action_tokens_team_id_idx" ON "arena"."action_tokens"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "tournaments_slug_key" ON "arena"."tournaments"("slug");

-- CreateIndex
CREATE INDEX "tournaments_status_idx" ON "arena"."tournaments"("status");

-- CreateIndex
CREATE INDEX "teams_login_email_idx" ON "arena"."teams"("login_email");

-- CreateIndex
CREATE INDEX "teams_tournament_id_status_idx" ON "arena"."teams"("tournament_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "teams_tournament_id_code_key" ON "arena"."teams"("tournament_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "teams_tournament_id_active_name_key" ON "arena"."teams"("tournament_id", "active_name");

-- CreateIndex
CREATE UNIQUE INDEX "teams_tournament_id_active_slot_no_key" ON "arena"."teams"("tournament_id", "active_slot_no");

-- CreateIndex
CREATE UNIQUE INDEX "teams_tournament_id_active_login_email_key" ON "arena"."teams"("tournament_id", "active_login_email");

-- CreateIndex
CREATE INDEX "team_members_tournament_id_idx" ON "arena"."team_members"("tournament_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_members_team_id_slot_key" ON "arena"."team_members"("team_id", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "team_members_active_tournament_id_game_uid_key" ON "arena"."team_members"("active_tournament_id", "game_uid");

-- CreateIndex
CREATE UNIQUE INDEX "team_members_active_tournament_id_mobile_key" ON "arena"."team_members"("active_tournament_id", "mobile");

-- CreateIndex
CREATE UNIQUE INDEX "team_members_active_tournament_id_active_ign_key" ON "arena"."team_members"("active_tournament_id", "active_ign");

-- CreateIndex
CREATE UNIQUE INDEX "wildcard_invites_token_hash_key" ON "arena"."wildcard_invites"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "wildcard_invites_team_id_key" ON "arena"."wildcard_invites"("team_id");

-- CreateIndex
CREATE INDEX "wildcard_invites_tournament_id_status_idx" ON "arena"."wildcard_invites"("tournament_id", "status");

-- CreateIndex
CREATE INDEX "substitute_requests_team_id_status_idx" ON "arena"."substitute_requests"("team_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "stages_tournament_id_order_key" ON "arena"."stages"("tournament_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "stage_groups_stage_id_label_key" ON "arena"."stage_groups"("stage_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "group_teams_stage_id_team_id_key" ON "arena"."group_teams"("stage_id", "team_id");

-- CreateIndex
CREATE INDEX "matches_status_idx" ON "arena"."matches"("status");

-- CreateIndex
CREATE UNIQUE INDEX "matches_stage_id_group_id_game_no_key" ON "arena"."matches"("stage_id", "group_id", "game_no");

-- CreateIndex
CREATE INDEX "match_submissions_match_id_idx" ON "arena"."match_submissions"("match_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_results_match_id_team_id_key" ON "arena"."match_results"("match_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_results_match_id_place_key" ON "arena"."match_results"("match_id", "place");

-- CreateIndex
CREATE INDEX "match_player_results_match_result_id_idx" ON "arena"."match_player_results"("match_result_id");

-- CreateIndex
CREATE UNIQUE INDEX "ocr_jobs_idempotency_key_key" ON "arena"."ocr_jobs"("idempotency_key");

-- CreateIndex
CREATE INDEX "ocr_jobs_match_id_idx" ON "arena"."ocr_jobs"("match_id");

-- CreateIndex
CREATE UNIQUE INDEX "message_outbox_idempotency_key_key" ON "arena"."message_outbox"("idempotency_key");

-- CreateIndex
CREATE INDEX "message_outbox_status_send_after_idx" ON "arena"."message_outbox"("status", "send_after");

-- CreateIndex
CREATE INDEX "complaints_tournament_id_status_idx" ON "arena"."complaints"("tournament_id", "status");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entity_id_idx" ON "arena"."audit_logs"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_at_idx" ON "arena"."audit_logs"("at");

-- AddForeignKey
ALTER TABLE "arena"."user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "arena"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "arena"."roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."user_roles" ADD CONSTRAINT "user_roles_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "arena"."roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "arena"."permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "arena"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."action_tokens" ADD CONSTRAINT "action_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "arena"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."action_tokens" ADD CONSTRAINT "action_tokens_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."scoring_profiles" ADD CONSTRAINT "scoring_profiles_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "arena"."games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."tournaments" ADD CONSTRAINT "tournaments_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "arena"."games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."tournaments" ADD CONSTRAINT "tournaments_scoring_profile_id_fkey" FOREIGN KEY ("scoring_profile_id") REFERENCES "arena"."scoring_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."teams" ADD CONSTRAINT "teams_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."team_members" ADD CONSTRAINT "team_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."team_members" ADD CONSTRAINT "team_members_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."wildcard_invites" ADD CONSTRAINT "wildcard_invites_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."wildcard_invites" ADD CONSTRAINT "wildcard_invites_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."wildcard_invites" ADD CONSTRAINT "wildcard_invites_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "arena"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."substitute_requests" ADD CONSTRAINT "substitute_requests_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."stages" ADD CONSTRAINT "stages_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."stages" ADD CONSTRAINT "stages_scoring_profile_id_fkey" FOREIGN KEY ("scoring_profile_id") REFERENCES "arena"."scoring_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."stage_groups" ADD CONSTRAINT "stage_groups_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "arena"."stages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."group_teams" ADD CONSTRAINT "group_teams_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "arena"."stage_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."group_teams" ADD CONSTRAINT "group_teams_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."matches" ADD CONSTRAINT "matches_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "arena"."stages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."matches" ADD CONSTRAINT "matches_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "arena"."stage_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_rooms" ADD CONSTRAINT "match_rooms_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "arena"."matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_checkins" ADD CONSTRAINT "match_checkins_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "arena"."matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_checkins" ADD CONSTRAINT "match_checkins_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_submissions" ADD CONSTRAINT "match_submissions_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "arena"."matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_submissions" ADD CONSTRAINT "match_submissions_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_submissions" ADD CONSTRAINT "match_submissions_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "arena"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_results" ADD CONSTRAINT "match_results_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "arena"."matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_results" ADD CONSTRAINT "match_results_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_player_results" ADD CONSTRAINT "match_player_results_match_result_id_fkey" FOREIGN KEY ("match_result_id") REFERENCES "arena"."match_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."match_player_results" ADD CONSTRAINT "match_player_results_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "arena"."team_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."ocr_jobs" ADD CONSTRAINT "ocr_jobs_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "arena"."matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."ocr_jobs" ADD CONSTRAINT "ocr_jobs_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "arena"."match_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."announcements" ADD CONSTRAINT "announcements_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."complaints" ADD CONSTRAINT "complaints_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."complaints" ADD CONSTRAINT "complaints_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "arena"."teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."complaints" ADD CONSTRAINT "complaints_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "arena"."matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."complaints" ADD CONSTRAINT "complaints_answered_by_id_fkey" FOREIGN KEY ("answered_by_id") REFERENCES "arena"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena"."ads" ADD CONSTRAINT "ads_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "arena"."tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

