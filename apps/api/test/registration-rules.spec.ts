import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoster, decide, firstFreeSlot, holdsSlot, registrationSchema, teamCode } from '../src/registrations/registration-rules';

const FF_UID = /^\d{8,12}$/;
const none = { players: [], teamNames: [] };

function form(overrides: Partial<Record<string, unknown>> = {}) {
  return registrationSchema.parse({
    name: 'Team Thunder',
    players: [
      { ign: 'THxRavi', uid: '123456781', mobile: '9876543210', email: 'Ravi@Example.com' },
      { ign: 'THxArun', uid: '123456782', mobile: '9876543211', email: '' },
      { ign: 'THxKarthik', uid: '123456783', mobile: '9876543212' },
      { ign: 'THxVijay', uid: '123456784', mobile: '9876543213' },
    ],
    ...overrides,
  });
}

describe('registration form', () => {
  it('accepts a valid team and lower-cases emails', () => {
    const r = buildRoster(form(), none, FF_UID);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.roster.length, 4);
      assert.equal(r.roster[0].isCaptain, true);
      assert.equal(r.roster[0].email, 'ravi@example.com');
      assert.equal(r.roster[1].email, undefined);
    }
  });

  it('needs exactly 4 players', () => {
    const bad = registrationSchema.safeParse({ name: 'X', players: [] });
    assert.equal(bad.success, false);
  });

  it('rejects a bad mobile at the schema level', () => {
    const bad = registrationSchema.safeParse({
      name: 'X',
      players: [1, 2, 3, 4].map((i) => ({ ign: 'p' + i, uid: '12345678' + i, mobile: '12345' })),
    });
    assert.equal(bad.success, false);
  });

  it('requires the captain email (engine rule)', () => {
    const f = form();
    f.players[0].email = undefined;
    const r = buildRoster(f, none, FF_UID);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.errors.some((e) => /Player 1: email/.test(e)));
  });

  it('rejects UIDs that do not match the game', () => {
    const f = form();
    f.players[2].uid = '12AB';
    const r = buildRoster(f, none, FF_UID);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.errors.includes('Player 3: game UID is not valid'));
  });

  it('blocks duplicates inside the team and against other teams', () => {
    const f = form();
    f.players[1].uid = f.players[0].uid;
    const r = buildRoster(f, { players: [{ name: 'THxVijay', uid: '999999999', mobile: '9000000000' }], teamNames: ['team thunder'] }, FF_UID);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.errors.some((e) => /same UID used twice/.test(e)));
      assert.ok(r.errors.some((e) => /already in another team/.test(e)));
      assert.ok(r.errors.includes('Team name already taken'));
    }
  });

  it('ignores an empty substitute and checks a filled one', () => {
    const blank = buildRoster(form({ sub: { ign: '', uid: '', mobile: '', email: '' } }), none, FF_UID);
    assert.equal(blank.ok, true);
    if (blank.ok) assert.equal(blank.roster.length, 4);

    const sub = buildRoster(form({ sub: { ign: 'THxSub', uid: '123456785', mobile: '9876543214' } }), none, FF_UID);
    assert.equal(sub.ok, true);
    if (sub.ok) {
      assert.equal(sub.roster.length, 5);
      assert.equal(sub.roster[4].isSub, true);
      assert.equal(sub.roster[4].slot, 5);
    }

    const badSub = buildRoster(form({ sub: { ign: 'THxSub', uid: '1', mobile: '9876543214' } }), none, FF_UID);
    assert.equal(badSub.ok, false);
  });
});

describe('slots and codes', () => {
  it('formats team codes', () => {
    assert.equal(teamCode('ff', 1), 'FF-0001');
    assert.equal(teamCode('FF', 252), 'FF-0252');
  });

  it('finds the lowest free slot', () => {
    assert.equal(firstFreeSlot([], 24), 1);
    assert.equal(firstFreeSlot([1, 2, 4], 24), 3);
    assert.equal(firstFreeSlot(Array.from({ length: 24 }, (_, i) => i + 1), 24), null);
  });

  it('only active slot entries hold a slot', () => {
    assert.equal(holdsSlot('PENDING', 'SLOT'), true);
    assert.equal(holdsSlot('APPROVED', 'SLOT'), true);
    assert.equal(holdsSlot('WAITLIST', 'SLOT'), false);
    assert.equal(holdsSlot('APPROVED', 'WILDCARD'), false);
  });
});

describe('admin decisions', () => {
  it('approves pending teams without a new slot', () => {
    assert.deepEqual(decide({ status: 'PENDING', entry: 'SLOT' }, 'APPROVE'), { ok: true, next: 'APPROVED', needsSlot: false, needsWildcardPlace: false });
  });
  it('needs a free slot to approve or promote a waitlisted team', () => {
    const a = decide({ status: 'WAITLIST', entry: 'SLOT' }, 'APPROVE');
    assert.ok(a.ok && a.needsSlot);
    const p = decide({ status: 'WAITLIST', entry: 'SLOT' }, 'PROMOTE');
    assert.ok(p.ok && p.next === 'PENDING' && p.needsSlot);
  });
  it('restores slot teams via a slot and Wild Cards via a Wild Card place', () => {
    const s = decide({ status: 'REJECTED', entry: 'SLOT' }, 'RESTORE');
    assert.ok(s.ok && s.needsSlot && !s.needsWildcardPlace);
    const w = decide({ status: 'WITHDRAWN', entry: 'WILDCARD' }, 'RESTORE');
    assert.ok(w.ok && w.needsWildcardPlace && !w.needsSlot);
  });
  it('refuses impossible moves', () => {
    assert.equal(decide({ status: 'REJECTED', entry: 'SLOT' }, 'APPROVE').ok, false);
    assert.equal(decide({ status: 'PENDING', entry: 'SLOT' }, 'PROMOTE').ok, false);
    assert.equal(decide({ status: 'WITHDRAWN', entry: 'SLOT' }, 'WITHDRAW').ok, false);
    assert.equal(decide({ status: 'APPROVED', entry: 'SLOT' }, 'RESTORE').ok, false);
  });
});
