// Boots the real Nest app (guards, pipes, filters, controllers) with a fake database,
// then calls it over HTTP. Checks the security wiring without needing the database.
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.NODE_ENV = 'test';

import 'reflect-metadata';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TokensService } from '../src/auth/tokens.service';

const tournament = {
  id: 'cup',
  slug: 'cup',
  name: 'Cup',
  status: 'REGISTRATION',
  capacity: 24,
  wildcardSlots: 0,
  regOpen: true,
  logoId: null,
  rulesMatch: 'Be on time\n\n Play fair ',
  rulesFair: null,
  sponsors: [{ id: 's1', name: 'Acme', logoId: 'l1', linkUrl: null }],
  game: { id: 'free-fire', name: 'Free Fire', teamSize: 4, maxSubs: 1, uidLabel: 'Free Fire UID' },
};

// Just enough of Prisma for the routes under test.
const fakePrisma = {
  $queryRaw: async () => [{ 1: 1 }],
  $disconnect: async () => undefined,
  tournament: { findUnique: async ({ where }: { where: { slug?: string } }) => (where.slug === 'cup' ? tournament : null) },
  stage: { count: async () => 0 },
  team: {
    count: async () => 0,
    findUnique: async () => ({ status: 'APPROVED', tournamentId: 'cup' }),
    findUniqueOrThrow: async () => ({ code: 'FF-0001', name: 'Thunder', members: [] }),
  },
  user: {
    findUnique: async ({ where }: { where: { id?: string } }) =>
      where.id === 'room-user'
        ? {
            email: 'room@x.co',
            isActive: true,
            roles: [{ tournamentId: null, role: { permissions: [{ permissionId: 'match.room.manage' }, { permissionId: 'result.submit' }] } }],
          }
        : null,
  },
};

let app: INestApplication;
let base: string;
let tokens: TokensService;

before(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(fakePrisma)
    .compile();
  app = mod.createNestApplication({ logger: false });
  app.use(cookieParser());
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  tokens = app.get(TokensService);
});

after(async () => {
  await app?.close();
});

const call = (path: string, init: RequestInit = {}) =>
  fetch(base + path, { ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });

describe('API wiring', () => {
  it('health is public', async () => {
    const r = await call('/health');
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
  });

  it('public tournament info is open to visitors', async () => {
    const r = await call('/tournaments/cup');
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.slotsFilled, 0);
    assert.equal(body.started, false);
    assert.deepEqual(body.rulesMatch, ['Be on time', 'Play fair']);
    assert.deepEqual(body.rulesFair, []);
    assert.deepEqual(body.sponsors, [{ id: 's1', name: 'Acme', logoUrl: '/media/l1', linkUrl: null }]);
  });

  it('ads, sponsors, uploads and dashboard numbers need a login; a bad file address is refused', async () => {
    for (const [path, method] of [
      ['/admin/tournaments/cup/media', 'POST'],
      ['/admin/tournaments/cup/logo', 'PUT'],
      ['/admin/tournaments/cup/sponsors', 'GET'],
      ['/admin/tournaments/cup/ads', 'POST'],
      ['/admin/sponsors/x', 'DELETE'],
      ['/admin/tournaments/cup/overview', 'GET'],
      ['/admin/tournaments/cup/whatsapp-templates', 'GET'],
      ['/admin/complaints/x/screenshot', 'GET'],
      ['/team/me/complaints/x/screenshot', 'POST'],
    ])
      assert.equal((await call(path, { method })).status, 401, path);
    assert.equal((await call('/media/not-an-id')).status, 400);
  });

  it('unknown tournaments are 404', async () => {
    assert.equal((await call('/tournaments/nope')).status, 404);
  });

  it('admin routes need a login', async () => {
    assert.equal((await call('/admin/tournaments/cup/teams')).status, 401);
    assert.equal((await call('/admin/teams/t1/decision', { method: 'POST', body: '{}' })).status, 401);
  });

  it('a forged token is refused', async () => {
    const r = await call('/admin/tournaments/cup/teams', { headers: { authorization: 'Bearer abc.def.ghi' } });
    assert.equal(r.status, 401);
  });

  it('a room creator cannot see contact details or approve teams', async () => {
    const auth = { authorization: 'Bearer ' + tokens.signAccess({ type: 'staff', userId: 'room-user' }) };
    assert.equal((await call('/admin/tournaments/cup/teams', { headers: auth })).status, 403);
    const r = await call('/admin/teams/t1/decision', { method: 'POST', headers: auth, body: JSON.stringify({ action: 'APPROVE' }) });
    assert.equal(r.status, 403);
  });

  it('a team token cannot use staff routes but can read its own team', async () => {
    const auth = { authorization: 'Bearer ' + tokens.signAccess({ type: 'team', teamId: 't1', tournamentId: 'cup' }) };
    assert.equal((await call('/admin/tournaments/cup/teams', { headers: auth })).status, 403);
    const me = await call('/team/me', { headers: auth });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).code, 'FF-0001');
  });

  it('staff tokens cannot use team-only routes', async () => {
    const auth = { authorization: 'Bearer ' + tokens.signAccess({ type: 'staff', userId: 'room-user' }) };
    assert.equal((await call('/team/me', { headers: auth })).status, 403);
  });

  it('registration input is checked before touching the database', async () => {
    const r = await call('/tournaments/cup/registrations', { method: 'POST', body: JSON.stringify({ name: '', players: [] }) });
    assert.equal(r.status, 400);
    const body = await r.json();
    assert.ok(Array.isArray(body.errors) && body.errors.length >= 2);
  });

  it('refresh without the cookie is refused', async () => {
    assert.equal((await call('/auth/refresh', { method: 'POST' })).status, 401);
  });

  it('login bodies are validated', async () => {
    assert.equal((await call('/auth/staff/login', { method: 'POST', body: JSON.stringify({ email: 'nope' }) })).status, 400);
  });
});
