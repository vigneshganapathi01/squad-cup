import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderEmail } from '../src/notifications/email-templates';

const link = 'https://www.justicearena.org/set-password#token=abc';
const base = { teamName: 'A & <b>B</b>', team: 'A & <b>B</b>', code: 'FF-0001', tournament: 'Cup', link, expiresAt: '2026-12-16T00:00:00Z', at: '2026-12-16T00:00:00Z' };

test('login and password emails: Justice Arena in the subject, link twice, values escaped', () => {
  for (const t of ['reset-password', 'staff-reset-password', 'set-password', 'password-changed', 'login-changed']) {
    const { subject, html } = renderEmail(t, base);
    assert.match(subject, /^Justice Arena: /, t);
    assert.ok(!subject.includes('undefined') && !html.includes('undefined'), t);
    assert.ok(!html.includes('A & <b>B</b>'), `${t} escapes the team name`);
    assert.match(html, /Team Justice Arena/);
    assert.match(html, /justicearena\.org\/art\/justice-arena\.png/);
    if (!t.endsWith('changed')) assert.equal(html.split(link).length - 1, 2, `${t} shows the link as button and text`);
  }
});
