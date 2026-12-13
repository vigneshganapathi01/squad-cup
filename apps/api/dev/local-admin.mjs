// LOCAL ONLY: gives the local test admin (admin@local.test) a fresh random password through the real
// set-password flow, and saves it in apps/api/.local-db/admin-login.txt (git-ignored, readable by you only).
// Needs the local database and the local API running. Run: node dev/local-admin.mjs
import crypto, { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIR, useLocalDb } from './local-env.mjs';
useLocalDb();
const { default: pg } = await import('pg');
const email = process.env.SEED_ADMIN_EMAIL || 'admin@local.test';
const api = process.env.API_URL || 'http://127.0.0.1:4000';
const token = randomBytes(32).toString('base64url');
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const u = (await c.query('select id from arena.users where email = $1', [email])).rows[0];
if (!u) throw new Error(`No user ${email}: run the local seed first`);
await c.query(
  `insert into arena.action_tokens (id, kind, token_hash, user_id, expires_at, created_at)
   values ($1, 'SET_PASSWORD', $2, $3, now() + interval '10 minutes', now())`,
  [crypto.randomUUID(), createHash('sha256').update(token).digest('hex'), u.id],
);
await c.end();
const password = randomBytes(18).toString('base64url');
const r = await fetch(`${api}/auth/set-password`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password }) });
if (!r.ok) throw new Error(`set-password failed: ${r.status} ${await r.text()}`);
writeFileSync(join(DIR, 'admin-login.txt'), `email=${email}\npassword=${password}\n`, { mode: 0o600 });
console.log(`Local admin ${email} ready. Login saved in apps/api/.local-db/admin-login.txt`);
