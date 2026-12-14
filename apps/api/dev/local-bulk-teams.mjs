// LOCAL ONLY: fills the local database with approved sample teams so a whole tournament can be played through.
// Run: node dev/local-bulk-teams.mjs <slot teams> <wild card teams>   (fake mobiles/UIDs/emails; nothing is sent)
import { randomUUID } from 'node:crypto';
import { useLocalDb } from './local-env.mjs';
useLocalDb();
const { default: pg } = await import('pg');
const wantSlots = Number(process.argv[2] ?? 48);
const wantWc = Number(process.argv[3] ?? 0);
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const t = (await c.query(`select id from arena.tournaments where slug = 'justice-cup-s2'`)).rows[0];
const count = async (entry) =>
  (await c.query(`select count(*)::int n from arena.teams where tournament_id = $1 and entry = $2 and status = 'APPROVED'`, [t.id, entry])).rows[0].n;
let code = (await c.query('select count(*)::int n from arena.teams where tournament_id = $1', [t.id])).rows[0].n;
let slot = (await c.query('select coalesce(max(slot_no),0)::int n from arena.teams where tournament_id = $1', [t.id])).rows[0].n;
async function add(entry) {
  code++;
  const id = 't' + randomUUID().replace(/-/g, '');
  const name = (entry === 'WILDCARD' ? 'WC Squad ' : 'Bulk Squad ') + code;
  const s = entry === 'SLOT' ? ++slot : null;
  const email = `bulk${code}@local.test`;
  await c.query(
    `insert into arena.teams (id, tournament_id, code, name, active_name, entry, status, slot_no, active_slot_no, source, login_email, active_login_email, decided_at, updated_at)
     values ($1,$2,$3,$4::varchar,lower($4::varchar),$5,'APPROVED',$6,$6,'import',$7::varchar,$7::varchar,now(),now())`,
    [id, t.id, 'FF-' + String(code).padStart(4, '0'), name, entry, s, email],
  );
  for (let i = 0; i < 4; i++) {
    const ign = `B${code}x${i + 1}`;
    await c.query(
      `insert into arena.team_members (id, team_id, tournament_id, slot, is_captain, ign, game_uid, mobile, active_tournament_id, active_ign, updated_at)
       values ($1,$2,$3,$4,$5,$6::varchar,$7,$8,$3::varchar,lower($6::varchar),now())`,
      [randomUUID(), id, t.id, i + 1, i === 0, ign, String(700000000 + code * 10 + i), String(8000000000 + code * 10 + i)],
    );
  }
}
let a = 0;
let w = 0;
while ((await count('SLOT')) < wantSlots) (await add('SLOT'), a++);
while ((await count('WILDCARD')) < wantWc) (await add('WILDCARD'), w++);
await c.end();
console.log(`Added ${a} slot teams and ${w} Wild Card teams (approved).`);
