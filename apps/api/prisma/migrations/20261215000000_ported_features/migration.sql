-- Same as infrastructure/database/upgrades/2026-12-15-ported-features.sql
ALTER TABLE "arena"."teams" ADD COLUMN IF NOT EXISTS "wa_opt_in" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "arena"."substitute_requests" ADD COLUMN IF NOT EXISTS "answer" VARCHAR(255);
