-- Justice Arena: "Join as Manager" on the registration form, with the manager's own login.
-- The owner runs this once in the Supabase SQL editor (project "squad-cup"), BEFORE the new server goes live. Safe to run again.
-- It only ADDS one table and one empty column to three tables of the arena schema. It deletes nothing, changes no team
-- and touches no other schema.
--
--   arena.managers                 one row per manager: Manager ID (MG-0001), contact details and their own password (stored hashed)
--   teams.manager_id               which manager registered the team (empty when a captain did)
--   refresh_tokens, action_tokens  the manager's logins and password links
begin;
create table if not exists arena.managers (
  id            char(36) primary key,
  tournament_id varchar(40) not null references arena.tournaments(id) on delete cascade on update cascade,
  code          varchar(20) not null,
  name          varchar(40) not null,
  mobile        varchar(15) not null,
  game_uid      varchar(20) not null,
  email         varchar(191) not null,
  password_hash varchar(255),
  failed_logins integer not null default 0,
  locked_until  timestamptz(3),
  created_at    timestamptz(3) not null default current_timestamp,
  updated_at    timestamptz(3) not null default current_timestamp
);
create unique index if not exists managers_tournament_id_code_key on arena.managers (tournament_id, code);
create unique index if not exists managers_tournament_id_email_key on arena.managers (tournament_id, email);
create unique index if not exists managers_tournament_id_mobile_key on arena.managers (tournament_id, mobile);
create unique index if not exists managers_tournament_id_game_uid_key on arena.managers (tournament_id, game_uid);
create index if not exists managers_email_idx on arena.managers (email);

alter table arena.teams add column if not exists manager_id char(36) references arena.managers(id) on delete set null on update cascade;
create index if not exists teams_manager_id_idx on arena.teams (manager_id);
alter table arena.refresh_tokens add column if not exists manager_id char(36) references arena.managers(id) on delete cascade on update cascade;
create index if not exists refresh_tokens_manager_id_idx on arena.refresh_tokens (manager_id);
alter table arena.action_tokens add column if not exists manager_id char(36) references arena.managers(id) on delete cascade on update cascade;
create index if not exists action_tokens_manager_id_idx on arena.action_tokens (manager_id);

-- Same locks as every other arena table: no access for the site's public keys, only the API's own role.
revoke all on arena.managers from public, anon, authenticated;
grant select, insert, update, delete on arena.managers to arena_app;
alter table arena.managers enable row level security;
drop policy if exists arena_app_all on arena.managers;
create policy arena_app_all on arena.managers for all to arena_app using (true) with check (true);
commit;

-- Check (every column should say true):
select
  (select count(*) = 3 from information_schema.columns where table_schema = 'arena' and column_name = 'manager_id'
     and table_name in ('teams', 'refresh_tokens', 'action_tokens')) as manager_columns,
  has_table_privilege('arena_app', 'arena.managers', 'insert') as api_can_save,
  not has_table_privilege('anon', 'arena.managers', 'select') and not has_table_privilege('authenticated', 'arena.managers', 'select') as public_keys_locked_out,
  (select relrowsecurity from pg_class where oid = 'arena.managers'::regclass) as row_security_on;
