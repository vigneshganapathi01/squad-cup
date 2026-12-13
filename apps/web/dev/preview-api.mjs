// Local PREVIEW API for the web app, used only until the real API has its Oracle database.
// No database, no emails, no passwords: data lives in memory and is lost when it stops.
// It answers the same public routes the web app calls (same shapes as apps/api), with the same team checks
// (the shared engine's validateTeam). Run: npm run dev:preview-api  (port 4000, localhost only).
import http from 'node:http';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('@justice/engine');

const PORT = Number(process.env.PORT || 4000);
const ORIGINS = new Set(['http://localhost:3000', 'http://127.0.0.1:3000']);

const t = {
  id: 'justice-cup-s2', slug: 'justice-cup-s2', name: 'Justice Cup Season 2', organiser: 'Don Justice Esports', status: 'REGISTRATION',
  capacity: 252, wildcardSlots: 12, regOpen: true, regOpensAt: null,
  regClosesAt: '2026-12-20T12:30:00.000Z', startsAt: '2026-12-27T12:30:00.000Z', prizePool: '₹50,000', rules: null,
  game: { id: 'free-fire', name: 'Free Fire', teamSize: 4, maxSubs: 1, uidLabel: 'Free Fire UID' },
};
const teams = []; // { id, code, name, entry, status, slotNo, players, subs, emailTo }
let seq = 0;

const active = () => teams.filter((x) => x.status !== 'REJECTED' && x.status !== 'WITHDRAWN');
const filled = () => teams.filter((x) => x.slotNo && (x.status === 'PENDING' || x.status === 'APPROVED')).length;

function register(body) {
  const p = (x = {}) => ({ name: String(x.ign ?? '').trim(), uid: String(x.uid ?? '').replace(/\D/g, ''), mobile: String(x.mobile ?? '').replace(/\D/g, ''), email: String(x.email ?? '').trim().toLowerCase() });
  const players = Array.isArray(body.players) ? body.players.map(p) : [];
  const sub = body.sub ? p(body.sub) : null;
  const subs = sub && !E.isBlankPlayer(sub) ? [sub] : [];
  const others = active().flatMap((x) => [...x.players, ...x.subs]);
  const errors = players.length !== 4 ? ['4 players are required'] : E.validateTeam({ name: String(body.name ?? ''), players, subs }, others, active().map((x) => x.name));
  if (!t.regOpen) return [403, { message: 'Registration is closed' }];
  if (errors.length) return [400, { message: 'Please fix these problems', errors }];
  const slotNo = filled() < t.capacity ? filled() + 1 : null;
  const team = { id: 't' + (++seq), code: 'FF-' + String(seq).padStart(4, '0'), name: String(body.name).trim(), entry: 'SLOT', status: slotNo ? 'PENDING' : 'WAITLIST', slotNo, players, subs, emailTo: players[0].email };
  teams.push(team);
  const { id, code, name, entry, status, emailTo } = team;
  return [201, { id, code, name, entry, status, slotNo, emailTo }];
}

http
  .createServer((req, res) => {
    const origin = req.headers.origin;
    if (origin && ORIGINS.has(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('access-control-allow-credentials', 'true');
      res.setHeader('access-control-allow-headers', 'content-type,authorization');
      res.setHeader('access-control-allow-methods', 'GET,POST,PATCH');
    }
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const url = (req.url || '').split('?')[0];
    let raw = '';
    req.on('data', (c) => {
      if (raw.length < 200_000) raw += c; // ignore oversized bodies
    });
    req.on('end', () => {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { return send(400, { message: 'Bad request' }); }
      if (req.method === 'GET' && url === '/health') return send(200, { ok: true, preview: true });
      if (req.method === 'GET' && url === `/tournaments/${t.slug}`) return send(200, { ...t, slotsFilled: filled(), waitlist: teams.filter((x) => x.status === 'WAITLIST').length });
      if (req.method === 'GET' && url === `/tournaments/${t.slug}/teams`)
        return send(200, teams.filter((x) => x.entry === 'SLOT' && (x.status === 'PENDING' || x.status === 'APPROVED')).map(({ code, name, slotNo, status }) => ({ code, name, slotNo, status })));
      if (req.method === 'POST' && url === `/tournaments/${t.slug}/registrations`) return send(...register(body));
      if (req.method === 'POST' && url === '/auth/team/forgot-password')
        return send(200, { message: 'Preview server: no emails are sent. On the real site a link to set a new password goes to the captain email.' });
      if (req.method === 'POST' && (url === '/auth/team/login' || url === '/auth/staff/login'))
        return send(401, { message: 'Logins work once the real server and its database are running. This is the local preview server.' });
      if (req.method === 'POST' && url === '/wildcard-invites/check') return send(200, { ok: false, status: 'invalid' });
      if (url.startsWith('/auth/') || url.startsWith('/team/') || url.startsWith('/admin/')) return send(401, { message: 'Please log in' });
      return send(404, { message: 'Not found' });
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Preview API (no database) on http://127.0.0.1:${PORT}`));
