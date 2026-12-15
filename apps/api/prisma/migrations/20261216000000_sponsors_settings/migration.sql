-- Same tables and columns as infrastructure/database/upgrades/2026-12-16-sponsors-settings.sql (which also sets the permissions).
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
