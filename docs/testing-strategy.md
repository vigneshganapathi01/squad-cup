# Testing strategy

## Current (verified)
- `prototype/engine.test.js`: engine + template unit tests – pass (13 Dec 2026).
- OCR: `test_extract.py`, `eval_*.mjs` against 3 sample screenshots.
- Everything else is manual checking in the browser preview.

## Target (draft)
- Port `engine.test.js` to the TypeScript engine first – it is the parity baseline.
- Unit (Jest) per service; API integration tests against a throwaway MySQL (Docker, CI only – not a local permanent install).
- Concurrency test: N parallel registrations for the last slot → exactly 1 succeeds.
- RBAC tests: every route × every role.
- OCR workflow: fixed screenshots → expected results; retry/idempotency.
- E2E (Playwright): register → approve → draw → room → result → standings → bracket.
- Migration tests: transform demo DB dump, reconcile counts and standings.
- Backup restore test before go-live.

## Phase 3 tests (14 Dec 2026)
- `npm test` at the repo root runs:
  - `packages/engine`: the original engine + template tests (unchanged);
  - `apps/api`: 34 tests with Node's built-in runner – registration rules, permissions, passwords/lockout, helpers, and an **HTTP wiring test** that boots the real Nest app with a fake database (login required, forged tokens refused, room creator blocked from contacts/approvals, team vs staff routes, input checks).
- Still needed once MySQL exists: integration tests against `esports_dev` (registration race for the last slot, unique indexes, refresh-token reuse), then Playwright E2E.
