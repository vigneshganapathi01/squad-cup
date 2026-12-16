import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRoster, contactErrors, type KnownManager, managerCode, MAX_MANAGER_TEAMS, registrationSchema } from '../src/registrations/registration-rules';

const manager = { mobile: '9000000001', uid: '900000001', email: 'boss@example.com' };
const known = (teams = 1): KnownManager => ({ id: 'm1', ...manager, teams });
const players = [1, 2, 3, 4].map((n) => ({ uid: `1234567${n}`, mobile: `987654321${n}` }));
const team = (o = {}, email = 'cap@example.com') => ({ email, manager: { ...manager, ...o }, players });

describe('Join as Manager', () => {
  it('the same mobile, UID and email can be used for up to 5 teams', () => {
    assert.deepEqual(contactErrors(team(), [], [], []), []);
    for (let n = 0; n < MAX_MANAGER_TEAMS; n++) assert.deepEqual(contactErrors(team(), [], [known(n)], []), []);
    assert.match(contactErrors(team(), [], [known(MAX_MANAGER_TEAMS)], [])[0], /up to 5 teams/);
  });

  it('refuses a manager when only some of the three match', () => {
    const msg = /only the same mobile number, UID and email/;
    for (const o of [{ mobile: '9000000002' }, { uid: '900000002' }, { email: 'other@example.com' }]) assert.match(contactErrors(team(o), [], [known()], [])[0], msg);
  });

  it('the manager and the captain need different emails (separate logins)', () => {
    assert.match(contactErrors(team({}, manager.email), [], [], [])[0], /different emails/);
    assert.match(contactErrors(team(), [manager.email], [], [])[0], /already used by a team captain/);
    assert.match(contactErrors({ email: manager.email, players }, [], [known()], [])[0], /belongs to a team manager/);
  });

  it("a manager never plays, and players never use a manager's details", () => {
    assert.match(contactErrors(team({ uid: players[0].uid }), [], [], [])[0], /does not play/);
    assert.match(contactErrors(team(), [], [], [{ uid: '1', mobile: manager.mobile }])[0], /does not play/);
    assert.match(contactErrors({ email: 'x@example.com', players: [{ uid: manager.uid, mobile: '9111111111' }] }, [], [known()], [])[0], /Player 1: .*team manager/);
  });

  it('an existing manager can be checked again, but not take over another one', () => {
    assert.deepEqual(contactErrors(team({ id: 'm1', mobile: '9000000005' }), [], [known(5)], []), []);
    assert.match(contactErrors(team({ id: 'm2' }), [], [known()], [])[0], /belong to another manager/);
  });

  it('captains keep the old rule: one email, one team, and an email is needed', () => {
    assert.deepEqual(contactErrors({ email: 'new@example.com', players }, ['cap@example.com'], [known()], []), []);
    assert.match(contactErrors({ email: 'cap@example.com', players }, ['cap@example.com'], [], [])[0], /already used by another team/);
    const t = { name: 'T', manager: { ...manager, name: 'Priya' }, players: players.map((p, i) => ({ ...p, ign: `P${i}`, email: '' })) };
    assert.equal(buildRoster(registrationSchema.parse(t), { players: [], teamNames: [] }, /^\d{8,12}$/).ok, false);
  });

  it('Manager IDs count up', () => {
    assert.equal(managerCode([]), 'MG-0001');
    assert.equal(managerCode(['MG-0001', 'MG-0010']), 'MG-0011');
  });
});
