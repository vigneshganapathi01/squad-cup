-- Justice Arena: use the new domain www.justicearena.org in emails.
-- Run once in Supabase → project squad-cup (live) → SQL Editor → New query → paste → Run.
--
-- What it changes: only the saved site address (settings.siteUrl).
-- Emails (team approved, temporary password, Wild Card invite, staff password) build their
-- "open the site" links from this value. Today it is https://squad-cup.vercel.app.
-- Nothing else (teams, stages, matches, results) is touched. The old address keeps working.

update settings
set data = jsonb_set(data, '{siteUrl}', '"https://www.justicearena.org"')
where id = 1;

-- Check: should show https://www.justicearena.org
select data->>'siteUrl' as site_url from settings where id = 1;

-- To undo:
-- update settings set data = jsonb_set(data, '{siteUrl}', '"https://squad-cup.vercel.app"') where id = 1;
