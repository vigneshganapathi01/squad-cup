// Seeds the local development database, then opens registration so the public pages work.
// Prints a one-time set-password link for the local admin. Run: npm run db:local:seed -w @justice/api
import { useLocalDb } from './local-env.mjs';
useLocalDb();
process.env.SEED_ADMIN_EMAIL ??= 'admin@local.test';
const seed = await import('../dist/prisma/seed.js');
await (seed.seedDone ?? seed.default?.seedDone);
const { default: pg } = await import('pg');
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query(`update arena.tournaments set status = 'REGISTRATION', reg_open = true where slug = 'justice-cup-s2' and status = 'DRAFT'`);
await c.end();
console.log('Local tournament justice-cup-s2 is open for registration.');
