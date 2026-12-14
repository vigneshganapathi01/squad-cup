import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// env() needs these to load; the values are fake (tests never call Meta).
process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET ??= 'x'.repeat(40);

import { metaTemplate, waParam } from '../src/notifications/whatsapp-sender.service';
import { waText } from '../src/notifications/whatsapp-texts';

describe('WhatsApp (Meta templates)', () => {
  it('cleans values the way Meta accepts them', () => {
    assert.equal(waParam('a\nb\tc'), 'a · b · c');
    assert.equal(waParam('a      b'), 'a   b');
    assert.equal(waParam(''), '-');
    assert.equal(waParam(null), '-');
    assert.equal(waParam('x'.repeat(2000)).length, 900);
  });

  it('team_registered: captain, team, tournament, Team ID, and no password', () => {
    const t = metaTemplate('team-registered', { captain: 'THxRavi', team: 'Team Thunder', tournament: 'Justice Cup Season 2', code: 'FF-0001' });
    assert.equal(t?.name, 'team_registered');
    assert.deepEqual(t?.params.slice(0, 4), ['THxRavi', 'Team Thunder', 'Justice Cup Season 2', 'FF-0001']);
    assert.match(t!.params[4], /email/);
  });

  it('team_approved only for an approval, with the slot or "Wild Card"', () => {
    const base = { captain: 'C', team: 'T', tournament: 'J', code: 'FF-0002' };
    assert.equal(metaTemplate('team-decision', { ...base, status: 'REJECTED' }), null);
    assert.deepEqual(metaTemplate('team-decision', { ...base, status: 'APPROVED', slotNo: 12 })?.params, ['C', 'T', 'J', 'FF-0002', '12']);
    assert.equal(metaTemplate('team-decision', { ...base, status: 'APPROVED', slotNo: null })?.params[4], 'Wild Card');
  });

  it('every other update goes through team_update with the full text', () => {
    const d = { captain: 'C', team: 'Team Thunder', match: 'Stage 1 Match 2', roomId: '123456', roomPassword: '99', slot: 4 };
    const t = metaTemplate('match-room', d);
    assert.equal(t?.name, 'team_update');
    assert.equal(t?.params[0], 'Team Thunder');
    assert.equal(t?.params[1], waText('match-room', d, 'C'));
    assert.match(t!.params[1], /Room ID: 123456/);
  });

  it('substitute answers read clearly both ways', () => {
    const d = { team: 'T', leaves: 'A', comesIn: 'B', answer: '' };
    assert.match(waText('substitute-update', { ...d, approved: true }, 'C')!, /approved: B comes in for A/);
    assert.match(waText('substitute-update', { ...d, approved: false, answer: 'UID is wrong' }, 'C')!, /not approved\. Reason: UID is wrong/);
  });
});
