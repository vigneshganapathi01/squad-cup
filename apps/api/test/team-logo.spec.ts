import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { logoSchema, MAX_LOGO_BYTES, registrationWithLogoSchema } from '../src/registrations/team-logo';

const png = (size = 64) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(size - 8)]);
const player = (n: number) => ({ ign: `P${n}`, uid: `1234567${n}`, mobile: `987654321${n}`, email: n === 1 ? 'c@example.com' : '' });
const team = { name: 'Team Thunder', players: [1, 2, 3, 4].map(player) };

describe('Team logo', () => {
  it('is required on the public forms', () => {
    const r = registrationWithLogoSchema.safeParse(team);
    assert.equal(r.success, false);
    assert.equal(r.error!.issues[0].message, 'Add your team logo');
    assert.equal(registrationWithLogoSchema.safeParse({ ...team, logo: '' }).success, false);
    assert.equal(registrationWithLogoSchema.safeParse({ ...team, logo: png().toString('base64') }).success, true);
  });

  it('must be a real picture', () => {
    for (const bad of ['<svg onload="alert(1)"/>', Buffer.from('<svg/>').toString('base64'), Buffer.from('GIF89a....').toString('base64'), 'not base64!'])
      assert.equal(logoSchema.safeParse(bad).success, false);
  });

  it('must be small', () => {
    assert.equal(logoSchema.safeParse(png(100 * 1024).toString('base64')).success, true);
    assert.equal(logoSchema.safeParse(png(MAX_LOGO_BYTES + 10).toString('base64')).success, false);
  });
});
