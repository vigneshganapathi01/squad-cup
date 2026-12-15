import { groupText } from './email-templates';

/**
 * The WhatsApp message templates (demo site WA_TPL). Meta approves the fixed words of each one once; {{1}}, {{2}} … are
 * filled in for each team. Admin → WhatsApp shows them, and waText() writes the queued messages from the same words, so
 * what the admin sees is what the captain gets.
 */
export interface WaTemplate {
  category: 'Utility' | 'Marketing';
  when: string;
  button?: string;
  /** Page the button opens. */
  path?: string;
  body: string;
  /** Second wording, for when Meta rejects the first. */
  backup: string;
}
export const WA_FOOTER = 'Don Justice Esports';
export const WA_TPL = {
  team_registered: {
    category: 'Utility', when: 'Right after a team registers', button: 'Open My Team', path: '/login',
    body: 'Hi {{1}}, your team {{2}} is registered for {{3}}. Your Team ID is {{4}}. Please check your email inbox and watch My Team for your registration status.',
    backup: 'Hi {{1}}, your team registration for {{2}} is received. Please check your email for your login details.',
  },
  team_approved: {
    category: 'Utility', when: 'Admin approves the team (Teams → Approve)', button: 'Open My Team', path: '/login',
    body: 'Hi {{1}}, your team {{2}} is approved for {{3}}. Your Team ID is {{4}} and your slot number is {{5}}. Please watch My Team for your group and match times.',
    backup: 'Hi {{1}}, your team {{2}} is approved. Please check My Team for your group and match times.',
  },
  tournament_reminder: {
    category: 'Utility', when: 'Day before the tournament starts (button above)', button: 'Open My Team', path: '/login',
    body: 'Hi {{1}}, this is a reminder that {{2}} starts on {{3}} at {{4}}. Please check in on My Team before your first match and keep your players ready.',
    backup: 'Hi {{1}}, your tournament starts on {{2}}. Please check My Team for your match times.',
  },
  stage_group: {
    category: 'Utility', when: 'A stage is published (Stages & groups → Publish)', button: 'View groups', path: '/groups',
    body: 'Hi {{1}}, your team is in {{2}} for {{3}}, slot {{4}}. Your first match starts on {{5}} at {{6}}. Please check in on My Team before each match.',
    backup: 'Hi {{1}}, your group for {{2}} is ready. Please check My Team for your group and match times.',
  },
  match_reminder: {
    category: 'Utility', when: 'About 1 hour before a match (button above)', button: 'Open My Team', path: '/login',
    body: 'Hi {{1}}, your next match, {{2}}, starts today at {{3}} on the {{4}} map. Please check in on My Team now. Room details will be shared before the start.',
    backup: 'Hi {{1}}, your next match starts today at {{2}}. Please check in on My Team now.',
  },
  match_room: {
    category: 'Utility', when: 'Room panel → save the room with "Show to teams now"',
    body: 'Hi {{1}}, the Free Fire custom room for {{2}} is open. Room ID: {{3}}. Room entry: {{4}}. Please sit in slot {{5}} and be ready before the match starts.',
    backup: 'Hi {{1}}, the room for your match is ready. Please open My Team to see the room details.',
  },
  match_rescheduled: {
    category: 'Utility', when: 'Room panel → Move match', button: 'View matches', path: '/schedule',
    body: 'Hi {{1}}, your match {{2}} has moved to {{3}} at {{4}}. The reason is: {{5}}. Please see the full schedule on the website.',
    backup: 'Hi {{1}}, the time of your match has changed. Please check My Team for the new schedule.',
  },
  match_cancelled: {
    category: 'Utility', when: 'Room panel → Cancel match', button: 'View matches', path: '/schedule',
    body: 'Hi {{1}}, your match {{2}} is cancelled. The reason is: {{3}}. The new time will be shown in the schedule on the website.',
    backup: 'Hi {{1}}, one of your matches is cancelled. Please check My Team for the new time.',
  },
  match_result: {
    category: 'Utility', when: 'A match result is approved (Results or Upload screenshots)', button: 'View standings', path: '/leaderboard',
    body: 'Hi {{1}}, the result for {{2}} is published. You placed {{3}} with {{4}} kills for a total of {{5}} points. See the full table on the website.',
    backup: 'Hi {{1}}, the result of your match is published. Please check the website for the full table.',
  },
  stage_standings: {
    category: 'Utility', when: 'Stage finished: teams that go through, and the Grand Final', button: 'View standings', path: '/leaderboard',
    body: 'Hi {{1}}, the results for {{2}} are complete. You finished in position {{3}} in {{4}} with {{5}} points. Your status: {{6}}. See the full standings on the website.',
    backup: 'Hi {{1}}, the stage results are published. Please check the website for the full standings.',
  },
  team_eliminated: {
    category: 'Utility', when: 'Stage finished: knocked-out teams (their last tournament message)', button: 'View standings', path: '/leaderboard',
    body: 'Hi {{1}}, your {{2}} run has ended. You finished in position {{3}} in {{4}} with {{5}} points. Thank you for playing, it was a great fight. We will keep you updated about our next tournament.',
    backup: 'Hi {{1}}, your {{2}} run has ended. You finished in position {{3}}. Thank you for taking part.',
  },
  substitute_update: {
    category: 'Utility', when: 'Admin decides a substitute request', button: 'Open My Team', path: '/login',
    body: 'Hi {{1}}, your substitute request ({{2}} out, {{3}} in) is {{4}}. Note from the organisers: {{5}}. Please check My Team for your current players.',
    backup: 'Hi {{1}}, your substitute request has been decided. Please check My Team for your current players.',
  },
  password_changed: {
    category: 'Utility', when: 'A team changes its password (not the first time it sets one)',
    body: 'Hi {{1}}, the settings of your team account were updated on {{2}}. If you did not make this change, please contact the organisers and check My Team.',
    backup: 'Hi {{1}}, your team account was updated on {{2}}. If you did not make this change, please contact the organisers.',
  },
  login_details_changed: {
    category: 'Utility', when: 'Captain email or mobile changed (also to the old number)',
    body: 'Hi {{1}}, the {{2}} on your team account was updated on {{3}}. If you did not make this change, please contact the organisers and check My Team.',
    backup: 'Hi {{1}}, your team account details were updated on {{2}}. If you did not make this change, please contact the organisers.',
  },
  next_tournament: {
    category: 'Marketing', when: '"Announce the next tournament" above, to captains who ticked the news box only', button: 'Register now', path: '/register',
    body: 'Hi {{1}}, thank you for playing {{2}}. Our next tournament, {{3}}, opens for registration on {{4}}. Tap below to see the details and register your squad.',
    backup: 'Hi {{1}}, our next tournament opens for registration on {{2}}. Tap below to see the details.',
  },
  complaint_update: {
    category: 'Utility', when: 'Admin answers a result complaint', button: 'Open My Team', path: '/login',
    body: 'Hi {{1}}, your result complaint about {{2}} has been checked. The answer from the organisers: {{3}}. Please check My Team for the result.',
    backup: 'Hi {{1}}, your result complaint has been checked. Please check My Team for the answer.',
  },
} satisfies Record<string, WaTemplate>;
export type WaName = keyof typeof WA_TPL;

/** Meta refuses template values with new lines, tabs, 4+ spaces in a row, or empty values. */
export function waParam(v: unknown): string {
  const s = String(v ?? '')
    .replace(/[\r\n\t]+/g, ' · ')
    .replace(/ {4,}/g, '   ')
    .trim()
    .slice(0, 900);
  return s || '-';
}
export const waFill = (name: WaName, params: string[]) => WA_TPL[name].body.replace(/\{\{(\d+)\}\}/g, (_, i) => params[Number(i) - 1] ?? '-');

const day = (iso: unknown) => new Date(String(iso)).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const time = (iso: unknown) => new Date(String(iso)).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

const fullDay = (iso: unknown) => new Date(String(iso)).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
/** The template adds its own full stop. */
const noStop = (v: unknown) => String(v ?? '').trim().replace(/[.\s]+$/, '');

/** The template and its values for a queued message, or null when no template says it (ClashSquad scores, older messages). */
export function waMessage(template: string, d: Record<string, unknown>, captain: string): { name: WaName; params: string[] } | null {
  const team = d.team ?? d.teamName;
  const out = (name: WaName, ...v: unknown[]) => ({ name, params: v.map(waParam) });
  switch (template) {
    case 'team-registered':
      return out('team_registered', captain, team, d.tournament, d.code);
    case 'team-decision':
      return d.status === 'APPROVED' ? out('team_approved', captain, team, d.tournament, d.code, d.slotNo || 'Wild Card') : null;
    case 'tournament-reminder':
      return d.at ? out('tournament_reminder', team, d.tournament, day(d.at), time(d.at)) : null;
    case 'stage-group':
      return d.firstMatch ? out('stage_group', team, groupText(d.group), `${d.tournament} ${d.stage}`, d.slot, day(d.firstMatch), time(d.firstMatch)) : null;
    case 'match-reminder':
      return d.map ? out('match_reminder', team, d.match, d.time, d.map) : null;
    case 'match-room':
      return out('match_room', team, d.match, d.roomId, d.roomPassword, d.slot);
    case 'match-result':
      return d.rounds == null && d.place ? out('match_result', team, d.match, `#${d.place}`, d.kills, d.points) : null;
    case 'stage-result': {
      // ClashSquad stages count game wins, not points, and older messages do not hold the group.
      if (!d.group || d.points == null || !/points$/.test(String(d.score ?? 'points'))) return null;
      return d.outcome === 'Eliminated'
        ? out('team_eliminated', team, d.tournament, d.rank, `${d.stage} · ${d.group}`, d.points)
        : out('stage_standings', team, d.stage, d.rank, d.group, d.points, d.outcome);
    }
    case 'substitute-update':
      return out('substitute_update', team, d.leaves, d.comesIn, d.approved ? 'approved' : 'not approved', d.answer || 'none');
    case 'match-moved':
      return out('match_rescheduled', team, d.match, day(d.at), time(d.at), noStop(d.reason));
    case 'match-cancelled':
      return out('match_cancelled', team, d.match, noStop(d.reason));
    case 'password-changed':
      return out('password_changed', team, fullDay(d.at));
    case 'login-changed':
      return out('login_details_changed', team, d.what, fullDay(d.at));
    case 'next-tournament':
      return out('next_tournament', captain, d.tournament, d.next, day(d.at));
    case 'complaint-update':
      return out('complaint_update', team, d.match || 'your match', d.answer);
    default:
      return null;
  }
}
