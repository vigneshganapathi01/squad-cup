// LOCAL ONLY: adds the registered teams of the OCR sample screenshot ocr-service/samples/match-b.webp to the local
// database (approved, with their exact In Game Names), so "Upload screenshots" can be tried end to end.
// Fake mobiles/UIDs, no emails are sent. Run: node dev/local-sample-teams.mjs
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useLocalDb } from './local-env.mjs';
useLocalDb();
const { default: pg } = await import('pg');
const here = dirname(fileURLToPath(import.meta.url));
const reg = JSON.parse(readFileSync(join(here, '../../../ocr-service/samples/registered.json'), 'utf8'))['match-b.webp'];
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const t = (await c.query(`select id from arena.tournaments where slug = 'justice-cup-s2'`)).rows[0];
let n = (await c.query('select count(*)::int n from arena.teams where tournament_id = $1', [t.id])).rows[0].n;
let added = 0;
for (const [rank, igns] of Object.entries(reg)) {
  if (rank.startsWith('_')) continue;
  const name = `Sample Lobby R${rank}`;
  if ((await c.query('select 1 from arena.teams where tournament_id = $1 and name = $2', [t.id, name])).rows.length) continue;
  n++;
  const id = 't' + randomUUID().replace(/-/g, '');
  const email = `sample.r${rank}@local.test`;
  await c.query(
    `insert into arena.teams (id, tournament_id, code, name, active_name, status, slot_no, active_slot_no, source, login_email, active_login_email, decided_at, updated_at)
     values ($1,$2,$3,$4::varchar,lower($4::varchar),'APPROVED',$5::int,$5::int,'import',$6::varchar,$6::varchar,now(),now())`,
    [id, t.id, 'FF-' + String(n).padStart(4, '0'), name, n, email],
  );
  for (const [i, ign] of igns.entries()) {
    await c.query(
      `insert into arena.team_members (id, team_id, tournament_id, slot, is_captain, ign, game_uid, mobile, active_tournament_id, active_ign, updated_at)
       values ($1,$2,$3,$4,$5,$6::varchar,$7,$8,$3::varchar,lower(trim($6::varchar)),now())`,
      [randomUUID(), id, t.id, i + 1, i === 0, ign.slice(0, 20), String(900000000 + Number(rank) * 10 + i), String(9000000000 + Number(rank) * 10 + i)],
    );
  }
  added++;
}
await c.end();
console.log(`Added ${added} sample teams (from samples/registered.json, match-b).`);
