# Roles and permissions

## Current (verified)

| Actor | How they sign in | Can do |
|---|---|---|
| Visitor | none (anon key) | read settings, stages, matches, public_teams; register a team; open Wild Card invite |
| Team (captain) | email (or Team ID if `team-accounts.sql`) + password → custom session token | own dashboard, check-in, complaints, update squad, request substitute, change password |
| Room creator (`staff.role='room'`) | Supabase Auth | RLS: full read/write on matches, rooms, checkins, complaints, notifications, group links, audit log; **read all teams incl. PII** |
| Admin (`staff.role='admin'`) | Supabase Auth | everything, incl. settings, teams, stages, staff, passwords, reset |

Gap: room creators can approve results by writing directly (migration-risks.md S-01).

## Proposed matrix (for review)

| Permission | Super admin | Tournament admin | Result reviewer | Room creator | Captain | Player | Visitor |
|---|---|---|---|---|---|---|---|
| tournament.create/edit/publish | ✓ | ✓ (own) | | | | | |
| staff.manage | ✓ | | | | | | |
| registration.approve | ✓ | ✓ | | | | | |
| team.view_private | ✓ | ✓ | ✓ (limited) | – (IGN only) | own | own | |
| match.room.manage | ✓ | ✓ | | ✓ | | | |
| result.submit | ✓ | ✓ | ✓ | ✓ | ✓ (own match) | | |
| result.approve | ✓ | ✓ | ✓ | | | | |
| ocr.run | ✓ | ✓ | ✓ | | | | |
| announcement.publish | ✓ | ✓ | | | | | |
| complaint.answer | ✓ | ✓ | ✓ | | | | |
| analytics.view | ✓ | ✓ | | | | | |
| team.edit_squad | ✓ | ✓ | | | ✓ (before lock) | | |
| public pages | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

Roles are data (`roles`, `role_permissions`), so the owner can create custom staff roles. Every check also verifies scope (tournament / team ownership) to stop IDOR.
