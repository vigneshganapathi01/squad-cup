-- Justice Arena: sponsors, ad uploads, tournament logo, rules lists, complaint and result screenshots,
-- cancelled matches and the "next tournament" opt-in.
-- The owner runs this once in the Supabase SQL editor (project "squad-cup"). Safe to run again.
-- It also includes everything from 2026-12-15-ported-features.sql, so this ONE file is enough.
-- It only ADDS columns and two tables to the arena schema. It deletes nothing and touches no other schema.
--
--   arena.media      uploaded pictures and short videos (ads, sponsor logos, the tournament logo, complaint screenshots)
--   arena.sponsors   sponsor name, logo and link, shown on the Overview page
begin;

-- From 2026-12-15-ported-features.sql
alter table arena.teams add column if not exists wa_opt_in boolean not null default false;
alter table arena.substitute_requests add column if not exists answer varchar(255);

create table if not exists arena.media (
  id            char(36) primary key,
  tournament_id varchar(40) not null references arena.tournaments(id) on delete cascade on update cascade,
  mime          varchar(40) not null,
  size          integer not null,
  data          bytea not null,
  is_public     boolean not null default true,
  created_at    timestamptz(3) not null default current_timestamp
);
create index if not exists media_tournament_id_idx on arena.media (tournament_id);

create table if not exists arena.sponsors (
  id            char(36) primary key,
  tournament_id varchar(40) not null references arena.tournaments(id) on delete cascade on update cascade,
  name          varchar(80) not null,
  logo_id       char(36) references arena.media(id) on delete set null on update cascade,
  link_url      varchar(255),
  is_active     boolean not null default true,
  sort_order    integer not null default 0,
  created_at    timestamptz(3) not null default current_timestamp
);
create index if not exists sponsors_tournament_id_idx on arena.sponsors (tournament_id);

alter table arena.ads add column if not exists media_id char(36) references arena.media(id) on delete set null on update cascade;
alter table arena.ads add column if not exists sort_order integer not null default 0;
alter table arena.tournaments add column if not exists logo_id char(36) references arena.media(id) on delete set null on update cascade;
alter table arena.tournaments add column if not exists rules_match text;
alter table arena.tournaments add column if not exists rules_fair text;
alter table arena.tournaments add column if not exists notify_paused boolean not null default false;

-- Result screenshots belong to a match; a cancelled match keeps its reason; captains choose news about the next tournament.
alter table arena.media add column if not exists match_id char(36) references arena.matches(id) on delete cascade on update cascade;
create index if not exists media_match_id_idx on arena.media (match_id);
alter table arena.matches add column if not exists cancel_reason varchar(200);
alter table arena.teams add column if not exists news_opt_in boolean not null default false;

-- Same locks as every other arena table: no access for the site's public keys, only the API's own role.
revoke all on arena.media, arena.sponsors from public, anon, authenticated;
grant select, insert, update, delete on arena.media, arena.sponsors to arena_app;
alter table arena.media enable row level security;
alter table arena.sponsors enable row level security;
drop policy if exists arena_app_all on arena.media;
create policy arena_app_all on arena.media for all to arena_app using (true) with check (true);
drop policy if exists arena_app_all on arena.sponsors;
create policy arena_app_all on arena.sponsors for all to arena_app using (true) with check (true);

commit;

-- Check (every column should say true):
select
  exists (select 1 from information_schema.columns where table_schema = 'arena' and table_name = 'teams' and column_name = 'wa_opt_in') as whatsapp_opt_in,
  exists (select 1 from information_schema.columns where table_schema = 'arena' and table_name = 'tournaments' and column_name = 'notify_paused') as new_settings,
  (select count(*) = 3 from information_schema.columns where table_schema = 'arena' and (table_name, column_name) in (('media', 'match_id'), ('matches', 'cancel_reason'), ('teams', 'news_opt_in'))) as match_tools,
  has_table_privilege('arena_app', 'arena.sponsors', 'insert') and has_table_privilege('arena_app', 'arena.media', 'insert') as api_can_save,
  not has_table_privilege('anon', 'arena.media', 'select') and not has_table_privilege('authenticated', 'arena.sponsors', 'select') as public_keys_locked_out,
  (select bool_and(relrowsecurity) from pg_class where oid in ('arena.media'::regclass, 'arena.sponsors'::regclass)) as row_security_on;
