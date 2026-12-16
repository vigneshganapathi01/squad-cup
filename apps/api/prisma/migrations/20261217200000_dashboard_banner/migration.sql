-- Dashboard banner: one for everyone (tournament) and one per staff member.
ALTER TABLE "arena"."tournaments" ADD COLUMN "banner_id" CHAR(36) REFERENCES "arena"."media"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "arena"."users" ADD COLUMN "banner_id" CHAR(36) REFERENCES "arena"."media"("id") ON DELETE SET NULL ON UPDATE CASCADE;
