-- Admin → Admins: ID, number and "choose a new password at the first login" for staff accounts.
ALTER TABLE "arena"."users" ADD COLUMN "code" VARCHAR(20), ADD COLUMN "mobile" VARCHAR(15), ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "users_code_key" ON "arena"."users"("code");
UPDATE "arena"."users" u SET "code" = 'AD-' || lpad(x.n::text, 4, '0')
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS n FROM "arena"."users") x WHERE x."id" = u."id";
-- Ads and sponsors are for the super admin only.
DELETE FROM "arena"."role_permissions" WHERE "role_id" = 'tournament_admin' AND "permission_id" = 'announcement.publish';
