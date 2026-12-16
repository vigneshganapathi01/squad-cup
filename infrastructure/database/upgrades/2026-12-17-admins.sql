-- Justice Arena: Admin → Admins (the super admin gives other people an admin login).
-- The owner runs this once in the Supabase SQL editor (project "squad-cup"), BEFORE the new server goes live. Safe to run again.
-- It adds three columns to arena.users (staff accounts), gives each staff account an ID, and takes Ads & sponsors away from
-- the "Tournament admin" role. It changes no password, no email, no team and no other schema.
begin;
alter table arena.users add column if not exists code varchar(20);
alter table arena.users add column if not exists mobile varchar(15);
alter table arena.users add column if not exists must_change_password boolean not null default false;
create unique index if not exists users_code_key on arena.users (code);

-- IDs for the staff accounts that have none yet, oldest first.
update arena.users u set code = 'AD-' || lpad((x.n + x.top)::text, 4, '0')
from (
  select id, row_number() over (order by created_at, id) as n,
    (select coalesce(max(split_part(code, '-', 2)::int), 0) from arena.users where code is not null) as top
  from arena.users where code is null
) x where x.id = u.id;

delete from arena.role_permissions where role_id = 'tournament_admin' and permission_id = 'announcement.publish';
commit;

-- Check: the last three columns should say true in every row.
select u.code, u.email, u.is_active, string_agg(r.role_id, ', ') as roles,
  exists (select 1 from arena.users o join arena.user_roles x on x.user_id = o.id
    where o.email = 'official@justicearena.org' and o.is_active and x.role_id = 'super_admin' and x.tournament_id is null) as official_is_super_admin,
  not exists (select 1 from arena.role_permissions where permission_id = 'announcement.publish' and role_id <> 'super_admin') as ads_super_admin_only,
  exists (select 1 from arena.role_permissions where role_id = 'tournament_admin' and permission_id = 'registration.approve') as admin_role_ready
from arena.users u left join arena.user_roles r on r.user_id = u.id
group by u.id order by u.code;
