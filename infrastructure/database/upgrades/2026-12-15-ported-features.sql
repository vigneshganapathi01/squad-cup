-- Justice Arena: upgrade for the features ported from the demo site (15 Dec 2026).
-- The owner runs this once in the Supabase SQL editor (project "squad-cup"). Safe to run again.
-- It only ADDS two columns to the arena schema. It changes no data and touches no other schema.
--
--   teams.wa_opt_in            the captain ticked "Send match updates to my WhatsApp" when registering
--   substitute_requests.answer the organiser's message to the team when approving or rejecting a substitute
begin;
alter table arena.teams add column if not exists wa_opt_in boolean not null default false;
alter table arena.substitute_requests add column if not exists answer varchar(255);
commit;

-- Check (both should say true):
select
  exists (select 1 from information_schema.columns where table_schema = 'arena' and table_name = 'teams' and column_name = 'wa_opt_in') as teams_have_wa_opt_in,
  exists (select 1 from information_schema.columns where table_schema = 'arena' and table_name = 'substitute_requests' and column_name = 'answer') as sub_requests_have_answer;
