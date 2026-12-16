import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_ROLES } from '../src/auth/permissions';
import { renderEmail } from '../src/notifications/email-templates';
import { adminChange, adminCode, adminInput, tempPassword } from '../src/staff/staff-rules';

describe('admins', () => {
  it('only the super admin has Ads & sponsors and the Admins section', () => {
    for (const [id, r] of Object.entries(DEFAULT_ROLES))
      for (const perm of ['staff.manage', 'announcement.publish'] as const) assert.equal(r.permissions.includes(perm), id === 'super_admin', `${id} ${perm}`);
  });
  it('gives the next Admin ID', () => {
    assert.equal(adminCode([]), 'AD-0001');
    assert.equal(adminCode(['AD-0001', null, 'AD-0007']), 'AD-0008');
  });
  it('needs a name, an email and a mobile number, and nothing else', () => {
    const ok = { name: 'Asha', email: ' Asha@Example.com ', mobile: '9876543210' };
    assert.equal(adminInput.parse(ok).email, 'asha@example.com');
    assert.equal(adminInput.safeParse({ ...ok, mobile: '12345' }).success, false);
    assert.equal(adminInput.safeParse({ ...ok, roleId: 'super_admin' }).success, false);
    assert.equal(adminChange.safeParse({ passwordHash: 'x' }).success, false);
  });
  it('makes different passwords without look-alike letters', () => {
    const all = Array.from({ length: 200 }, () => tempPassword());
    assert.equal(new Set(all).size, 200);
    assert.ok(all.every((x) => x.length === 14 && !/[0O1lIio]/.test(x)));
  });
  it('emails the login details, escaped', () => {
    const { subject, html } = renderEmail('admin-login', { name: '<b>A</b>', code: 'AD-0002', email: 'a@b.co', tempPassword: 'Abc234', loginUrl: 'https://www.justicearena.org/staff/login' });
    assert.equal(subject, 'Justice Arena: Your admin login');
    for (const x of ['AD-0002', 'a@b.co', 'Abc234', '/staff/login']) assert.ok(html.includes(x), x);
    assert.ok(!html.includes('<b>A</b>') && !html.includes('undefined'));
  });
});
