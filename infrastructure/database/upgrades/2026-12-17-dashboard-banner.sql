-- Justice Arena: Admin → Dashboard banner (the super admin changes the picture on the admin dashboard).
-- The owner runs this once in the Supabase SQL editor (project "squad-cup"), BEFORE the new server goes live. Safe to run again.
-- It only ADDS two empty columns: the banner for all admins, and a banner for one person.
-- It deletes nothing and changes no password, no team and no other schema.
begin;
alter table arena.tournaments add column if not exists banner_id char(36) references arena.media(id) on delete set null on update cascade;
alter table arena.users add column if not exists banner_id char(36) references arena.media(id) on delete set null on update cascade;
commit;

-- Check: this should say 2.
select count(*) as banner_columns from information_schema.columns
where table_schema = 'arena' and column_name = 'banner_id' and table_name in ('tournaments', 'users');
