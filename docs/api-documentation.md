# API documentation

## Current API surface (verified, `cloud.js`)
No HTTP backend of our own. The browser calls Supabase directly:
- REST tables: settings, staff, teams, stages, matches, match_rooms, checkins, complaints, audit_log, notifications, group_links, wc_invites, sub_requests (staff, via RLS); public read of settings/stages/matches/public_teams.
- RPC: register_team(_wa), register_wildcard(_wa), wc_invite_info, team_login, team_logout, team_reset_password, team_change_password, team_dashboard, team_checkin, team_update_squad, team_request_sub, raise_complaint; admin_send_logins, admin_login_status, admin_email_log, admin_set_password, admin_team_passwords, admin_send_wc_invite, admin_decide_sub, admin_wa_status, admin_wa_send, admin_wa_log, admin_reset.
- OCR service: `GET /health`, `POST /extract` (multipart shot1, shot2; Bearer staff JWT).

## Target REST API (outline for Phase 2)
`/auth/{login,refresh,logout,forgot,reset}` · `/me` · `/games` · `/tournaments[/:id]` · `/tournaments/:id/registrations` · `/teams[/:id]` (+ `/members`, `/substitutes`) · `/wildcard-invites` · `/stages/:id/groups` · `/matches[/:id]` (+ `/room`, `/checkin`, `/submissions`, `/results`, `/approve`) · `/ocr/jobs` · `/standings?stage=` · `/brackets/:stageId` · `/complaints` · `/announcements` · `/notifications` · `/admin/audit` · `/admin/analytics`. Full DTOs written after approval.

## Implemented in Phase 3 (branch `nextgen`)
All bodies are JSON. Errors: `{ statusCode, message, errors?[] }`. 401 = log in, 403 = no permission, 409 = already taken, 429 = too many tries.

| Method + path | Who | What |
|---|---|---|
| GET `/health`, GET `/health/ready` | public | Process up / database answers |
| POST `/auth/staff/login` `{email,password}` | public (10/min) | Access token + refresh cookie |
| POST `/auth/team/login` `{login,password}` | public (10/min) | `login` = captain email or Team ID (FF-0001) |
| POST `/auth/refresh` | refresh cookie | New access token; rotates the cookie; reuse revokes the session family |
| POST `/auth/logout` | refresh cookie | Revokes the session family |
| POST `/auth/set-password` `{token,password}` | one-time link | First password or reset (team or staff); logs out other sessions |
| POST `/auth/team/forgot-password` `{email}` | public (5/min) | `{ok,message}`: says if the email is a captain's (owner's decision); at most one email per 10 min |
| GET `/auth/me` | logged in | Who am I (+ permissions for staff) |
| GET `/tournaments/:slug` | public | Tournament info + slots filled + waitlist |
| GET `/tournaments/:slug/teams` | public | Slot teams (name, code, slot, status) – no contact details |
| POST `/tournaments/:slug/registrations` | public (5/hour/IP) | Register `{name, players[4]{ign,uid,mobile,email?}, sub?}` |
| GET `/team/me` | team | Own team and squad |
| GET `/admin/tournaments` | staff | Tournaments this staff member has a role in |
| POST `/admin/tournaments` | `tournament.manage` (global) | Create |
| PATCH `/admin/tournaments/:id` | `tournament.manage` | Settings (capacity, Wild Card places, registration open/close, status…) |
| GET `/admin/tournaments/:id/teams?status=` | `registration.view` | Teams with squads and contacts |
| POST `/admin/teams/:teamId/decision` `{action,note?}` | `registration.approve` | APPROVE, REJECT, WITHDRAW, PROMOTE, RESTORE |
| POST/GET `/admin/tournaments/:id/wildcard-invites` | `wildcard.manage` | Create (link shown once; optional email) / list |
| POST `/admin/wildcard-invites/:id/revoke` | `wildcard.manage` | Cancel an open invite |
| POST `/wildcard-invites/check` `{token}` | public | Is the invite usable? |
| POST `/wildcard-invites/register` `{token, team}` | public (10/hour/IP) | Register a Wild Card team (invite used once) |
