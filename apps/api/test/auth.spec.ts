import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrants, can, Principal } from '../src/auth/principal';
import { afterFailedLogin, hashPassword, isLocked, verifyPassword } from '../src/auth/password';
import { DEFAULT_ROLES } from '../src/auth/permissions';
import { randomToken, sha256, newTeamId } from '../src/common/crypto';
import { dbSsl, pgPoolConfig } from '../src/config/env';

const staff = (rows: Array<{ tournamentId: string | null; permissions: string[] }>): Principal => ({
  type: 'staff',
  id: 'u1',
  email: 'a@b.co',
  grants: buildGrants(rows),
});

describe('permissions', () => {
  it('global roles work in every tournament', () => {
    const p = staff([{ tournamentId: null, permissions: ['registration.approve'] }]);
    assert.equal(can(p, 'registration.approve', 'cup-1'), true);
    assert.equal(can(p, 'registration.approve'), true);
  });
  it('tournament roles work only in that tournament', () => {
    const p = staff([{ tournamentId: 'cup-1', permissions: ['registration.approve'] }]);
    assert.equal(can(p, 'registration.approve', 'cup-1'), true);
    assert.equal(can(p, 'registration.approve', 'cup-2'), false);
    assert.equal(can(p, 'registration.approve'), false);
  });
  it('teams and visitors have no staff permissions', () => {
    assert.equal(can({ type: 'team', id: 't1', tournamentId: 'cup-1' }, 'registration.view', 'cup-1'), false);
    assert.equal(can(null, 'registration.view', 'cup-1'), false);
  });
  it('room creators cannot approve results (fix for S-01)', () => {
    assert.equal(DEFAULT_ROLES.room_creator.permissions.includes('result.approve'), false);
    assert.equal(DEFAULT_ROLES.room_creator.permissions.includes('registration.view'), false);
  });
});

describe('passwords', () => {
  it('hashes with argon2id and verifies', async () => {
    const h = await hashPassword('correct horse battery');
    assert.match(h, /^\$argon2id\$/);
    assert.equal(await verifyPassword(h, 'correct horse battery'), true);
    assert.equal(await verifyPassword(h, 'wrong'), false);
    assert.equal(await verifyPassword(null, 'anything'), false);
  });
  it('locks after 5 failures for 15 minutes', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    assert.equal(afterFailedLogin(3, now).lockedUntil, null);
    const locked = afterFailedLogin(4, now);
    assert.equal(locked.failedLogins, 5);
    assert.equal(locked.lockedUntil?.toISOString(), '2026-12-14T10:15:00.000Z');
    assert.equal(isLocked(locked.lockedUntil, now), true);
    assert.equal(isLocked(locked.lockedUntil, new Date('2026-12-14T10:16:00Z')), false);
  });
});

describe('helpers', () => {
  it('makes long random tokens and stable hashes', () => {
    const a = randomToken();
    assert.ok(a.length >= 43);
    assert.notEqual(a, randomToken());
    assert.equal(sha256('x'), sha256('x'));
    assert.equal(sha256('x').length, 64);
  });
  it('keeps the existing team id format', () => {
    assert.match(newTeamId(), /^t[0-9a-f]{32}$/);
  });
  it('splits the database URL without losing special characters', () => {
    const o = pgPoolConfig('postgresql://arena_app.abc:p%40ss%3Aword@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=disable', dbSsl('require'), 5);
    assert.deepEqual(o, {
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 5432,
      user: 'arena_app.abc',
      password: 'p@ss:word',
      database: 'postgres',
      ssl: { rejectUnauthorized: false }, // an sslmode in the address cannot switch TLS off
      max: 5,
      application_name: 'justice-arena-api',
    });
  });
  it('checks the database certificate unless told otherwise', () => {
    assert.deepEqual(dbSsl('verify'), { rejectUnauthorized: true });
    assert.equal(dbSsl('off'), false);
  });
});
