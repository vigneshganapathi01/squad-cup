-- Same table and columns as infrastructure/database/upgrades/2026-12-16-team-manager.sql (which also sets the permissions).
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
