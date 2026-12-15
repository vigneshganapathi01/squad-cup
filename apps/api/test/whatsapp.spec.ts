import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// env() needs these to load; the values are fake (tests never call Meta).
process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET ??= 'x'.repeat(40);

import { metaTemplate } from '../src/notifications/whatsapp-sender.service';
import { waParam } from '../src/notifications/whatsapp-templates';
import { WA_TPL, waFill, waMessage, type WaName } from '../src/notifications/whatsapp-templates';
import { waText } from '../src/notifications/whatsapp-texts';
import { byteRange, mediaMime, moved } from '../src/site/site.service';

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
    assert.match(waText('substitute-update', { ...d, approved: true }, 'C')!, /\(A out, B in\) is approved\. Note from the organisers: none\./);
    assert.match(waText('substitute-update', { ...d, approved: false, answer: 'UID is wrong' }, 'C')!, /is not approved\. Note from the organisers: UID is wrong\./);
  });
});

describe('WhatsApp message templates', () => {
  it('follow Meta\'s rules: numbered values in order, not at the start or end, and a backup wording', () => {
    for (const [name, t] of Object.entries(WA_TPL)) {
      for (const text of [t.body, t.backup]) {
        const nums = [...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
        assert.deepEqual(nums, nums.map((_, i) => i + 1), name);
        assert.ok(!/^\{\{/.test(text) && !/\}\}$/.test(text), name);
        assert.ok(text.length <= 1024, name);
      }
    }
  });

  it('every queued message gives each template the right number of values', () => {
    const base = { team: 'T', tournament: 'J', code: 'FF-1', stage: 'Stage 1', group: '3', slot: 2, rank: 4, points: 30, match: 'M1', at: '2026-12-27T12:30:00Z' };
    const cases: Array<[string, Record<string, unknown>, WaName]> = [
      ['team-registered', {}, 'team_registered'],
      ['team-decision', { status: 'APPROVED' }, 'team_approved'],
      ['tournament-reminder', {}, 'tournament_reminder'],
      ['stage-group', { firstMatch: base.at }, 'stage_group'],
      ['match-reminder', { time: '6:00 pm', map: 'Bermuda' }, 'match_reminder'],
      ['match-room', { roomId: '1', roomPassword: '2' }, 'match_room'],
      ['match-result', { place: 1, kills: 8, points: 20, rounds: null }, 'match_result'],
      ['stage-result', { outcome: 'Qualified for the next stage', score: '30 points' }, 'stage_standings'],
      ['stage-result', { outcome: 'Eliminated', score: '30 points' }, 'team_eliminated'],
      ['substitute-update', { leaves: 'A', comesIn: 'B', approved: true }, 'substitute_update'],
      ['complaint-update', { answer: 'Fixed' }, 'complaint_update'],
      ['match-moved', { reason: 'server issue.' }, 'match_rescheduled'],
      ['match-cancelled', { reason: 'not enough teams' }, 'match_cancelled'],
      ['password-changed', {}, 'password_changed'],
      ['login-changed', { what: 'captain email' }, 'login_details_changed'],
      ['next-tournament', { next: 'Season 3' }, 'next_tournament'],
    ];
    for (const [tpl, d, name] of cases) {
      const m = waMessage(tpl, { ...base, ...d }, 'C');
      assert.equal(m?.name, name);
      assert.equal(m!.params.length, new Set(WA_TPL[name].body.match(/\{\{\d+\}\}/g)).size, name);
      assert.ok(!waFill(name, m!.params).includes('{{'), name);
    }
  });

  it('news about the next tournament never goes out in the update template', () => {
    assert.equal(metaTemplate('next-tournament', { captain: 'C', team: 'T', tournament: 'J', next: 'S3', at: '2027-02-01T06:30:00Z' }), null);
  });

  it('the reason of a moved match does not end with two full stops', () => {
    const text = waText('match-moved', { team: 'T', match: 'M', at: '2027-01-02T14:30:00Z', reason: 'server issue.' }, 'C')!;
    assert.match(text, /moved to 2 Jan at 8:00 pm\. The reason is: server issue\. Please/i);
  });

  it('ClashSquad scores and older messages keep their own wording', () => {
    assert.match(waText('match-result', { match: 'M', rounds: 4, opponentRounds: 1, won: true, kills: 9 }, 'C')!, /won the game 4–1/);
    assert.match(waText('stage-result', { team: 'T', stage: 'S', rank: 1, points: 0, group: 'Pair 1', score: '2 game win(s)', outcome: 'Eliminated', tournament: 'J' }, 'C')!, /2 game win/);
    assert.match(waText('tournament-reminder', { tournament: 'J', when: '27 Dec' }, 'C')!, /starts on 27 Dec/);
  });
});

describe('uploads', () => {
  it('knows a file by its first bytes', () => {
    assert.equal(mediaMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
    assert.equal(mediaMime(Buffer.from('\0\0\0\x18ftypmp42', 'latin1')), 'video/mp4');
    assert.equal(mediaMime(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), 'video/webm');
    assert.equal(mediaMime(Buffer.from('<svg onload=alert(1)>')), null);
    assert.equal(mediaMime(Buffer.from('<!doctype html>')), null);
  });
  it('byte ranges', () => {
    assert.equal(byteRange(undefined, 100), null);
    assert.deepEqual(byteRange('bytes=0-1', 100), [0, 1]);
    assert.deepEqual(byteRange('bytes=50-', 100), [50, 99]);
    assert.deepEqual(byteRange('bytes=-10', 100), [90, 99]);
    assert.equal(byteRange('bytes=100-', 100), 'bad');
  });
  it('moves one place, and stays inside the list', () => {
    assert.deepEqual(moved(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
    assert.deepEqual(moved(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
    assert.deepEqual(moved(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
  });
});
