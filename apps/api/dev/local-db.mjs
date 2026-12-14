// LOCAL development database: real Postgres (PGlite, runs inside Node, nothing to install), saved in
// apps/api/.local-db/ (git-ignored). It is built from the SAME file the owner runs on Supabase
// (infrastructure/database/supabase-arena.sql), and the API connects as arena_app, so permissions match.
// Run: npm run db:local -w @justice/api   (port 55432, localhost only). Delete apps/api/.local-db to start over.
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIR, PORT } from './local-env.mjs';

const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(DIR, { recursive: true });
const db = new PGlite(join(DIR, 'pgdata'));
const fresh = !(await db.query(`select 1 from pg_namespace where nspname = 'arena'`)).rows.length;
if (fresh) {
  // Supabase's built-in roles, so the same SQL file runs unchanged.
  await db.exec(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  end $$;`);
  const sql = readFileSync(join(here, '../../../infrastructure/database/supabase-arena.sql'), 'utf8');
  const res = await db.exec(sql.replace('CHANGE_ME_ARENA_APP_PASSWORD', 'local'));
  const checks = res.at(-1).rows[0];
  console.log('Created the arena tables. Security checks:', Object.values(checks).every(Boolean) ? 'all true' : checks);
}
// Upgrades (the same files the owner runs on Supabase). Each is safe to run again, so run them every start.
const upDir = join(here, '../../../infrastructure/database/upgrades');
for (const f of readdirSync(upDir).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(upDir, f), 'utf8'));
// Everything from here on runs as the API's own role, like on Supabase.
await db.exec('set role arena_app; set search_path = arena');
// A few connections (the API keeps one; helper scripts may open more). They share one session, so the
// API's pool stays at 1 (dev/local-env.mjs) to keep its transactions whole.
const server = new PGLiteSocketServer({ db, port: PORT, host: '127.0.0.1', maxConnections: 5 });
await server.start();
console.log(`Local database ready on 127.0.0.1:${PORT} (data in apps/api/.local-db)`);
const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
