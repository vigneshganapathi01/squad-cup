/** Email texts (plain, simple English). Each returns a subject and HTML; values are escaped. */
const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const ist = (iso: unknown) =>
  iso ? new Date(String(iso)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST' : '';
const wrap = (title: string, body: string, why = 'You get this email because your team registered.') => `<!doctype html><html><body style="margin:0;background:#0f1220;font-family:Arial,Helvetica,sans-serif;color:#e8ecf5">
<div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#1a1f33;border:1px solid #2c3352;border-radius:8px;padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;color:#fff">${title}</h1>${body}</div>
<p style="font-size:12px;color:#8a93ad;margin-top:12px">Community Free Fire tournament. Not affiliated with Garena. ${why}</p></div></body></html>`;
const btn = (href: unknown, text: string) =>
  `<p style="margin:18px 0"><a href="${esc(href)}" style="background:#33c3f0;color:#04131c;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:6px;display:inline-block">${text}</a></p>`;
/** Older payloads hold only the label ('3'); newer ones the name ('Group 3', 'Tier 1', 'Pair 2'). */
export const groupText = (g: unknown) => (/^\d+$|^[A-Z]$/.test(String(g)) ? `Group ${g}` : String(g));
/** '41 points', or a ClashSquad score ('2 game win(s)'). */
export const scoreText = (d: Record<string, unknown>) => String(d.score ?? `${d.points} points`);
const p = (t: string) => `<p style="line-height:1.5;margin:0 0 10px">${t}</p>`;

export function renderEmail(template: string, d: Record<string, unknown>): { subject: string; html: string } {
  switch (template) {
    case 'team-registered':
      return {
        subject: `${d.tournament}: ${d.teamName} is registered (Team ID ${d.code})`,
        html: wrap(
          'Your team is registered',
          p(`<b>${esc(d.teamName)}</b> is registered for <b>${esc(d.tournament)}</b>.`) +
            p(`Team ID: <b>${esc(d.code)}</b>${d.slotNo ? ` · Slot ${esc(d.slotNo)}` : ''} · Status: ${esc(String(d.status).toLowerCase())}`) +
            p('Set your team password to log in on My Team (captain email or Team ID + password):') +
            btn(d.link, 'Set team password') +
            p(`<span style="color:#8a93ad;font-size:13px">This link works once, until ${esc(ist(d.expiresAt))}.</span>`),
        ),
      };
    case 'reset-password':
      return {
        subject: `Reset the password of ${d.teamName}`,
        html: wrap('Reset your team password', p(`Someone asked to reset the password of <b>${esc(d.teamName)}</b> (${esc(d.code)}).`) + btn(d.link, 'Choose a new password') + p(`<span style="color:#8a93ad;font-size:13px">This link works once, until ${esc(ist(d.expiresAt))}. If you did not ask, ignore this email.</span>`)),
      };
    case 'staff-reset-password':
      return {
        subject: 'Reset your staff password',
        html: wrap(
          'Reset your staff password',
          p('Someone asked to reset the password of your staff login on Justice Arena.') +
            btn(d.link, 'Choose a new password') +
            p(`<span style="color:#8a93ad;font-size:13px">This link works once, until ${esc(ist(d.expiresAt))}. If you did not ask, ignore this email.</span>`),
          'You get this email because you have a staff login.',
        ),
      };
    case 'set-password':
      if (!d.teamName) return { subject: 'Set your password', html: wrap('Set your password', btn(d.link, 'Set password')) };
      return {
        subject: `${d.tournament}: your team login for ${d.teamName} (Team ID ${d.code})`,
        html: wrap(
          'Your team login',
          p(`Here is the login link for <b>${esc(d.teamName)}</b> (Team ID <b>${esc(d.code)}</b>) in <b>${esc(d.tournament)}</b>.`) +
            p('Set your team password, then log in on My Team with the captain email or Team ID and that password:') +
            btn(d.link, 'Set team password') +
            p(`<span style="color:#8a93ad;font-size:13px">This link works once, until ${esc(ist(d.expiresAt))}.</span>`),
        ),
      };
    case 'team-decision': {
      const s = String(d.status);
      const line =
        s === 'APPROVED' ? `is <b>approved</b>${d.slotNo ? ` for slot ${esc(d.slotNo)}` : ''}. You will get your group and match times by email and on My Team.` :
        s === 'WAITLIST' ? 'is on the <b>waitlist</b>. You get a slot if a registered team drops out.' :
        s === 'REJECTED' ? 'was <b>not accepted</b>.' :
        s === 'WITHDRAWN' ? 'has been <b>withdrawn</b>.' : `is now ${esc(s.toLowerCase())}.`;
      return {
        subject: `${d.tournament}: ${d.teamName} ${s === 'APPROVED' ? 'is approved ✅' : s.toLowerCase()}`,
        html: wrap('Registration update', p(`Your team <b>${esc(d.teamName)}</b> (${esc(d.code)}) ${line}`) + (d.note ? p(`Note from the organiser: ${esc(d.note)}`) : '')),
      };
    }
    case 'wildcard-invite':
      return { subject: `You are invited to ${d.tournament} as a Wild Card`, html: wrap('Wild Card invite', p(`You are invited to play <b>${esc(d.tournament)}</b> as a Wild Card team.`) + btn(d.link, 'Register your team') + p('<span style="color:#8a93ad;font-size:13px">This link is for your team only. Do not share it.</span>')) };
    case 'stage-group':
      return {
        subject: `${d.tournament}: ${d.stage}, ${groupText(d.group)}`,
        html: wrap(`${esc(d.stage)}: your group`, p(`<b>${esc(d.team)}</b> plays in <b>${esc(groupText(d.group))}</b>, slot <b>${esc(d.slot)}</b>.`) + p(`First match: <b>${esc(ist(d.firstMatch))}</b>.`) + p('Check in on My Team before every match. The room ID and password appear there 15 minutes before the start. Never share them.')),
      };
    case 'stage-result':
      return {
        subject: `${d.tournament}: ${d.stage} result for ${d.team}`,
        html: wrap(`${esc(d.stage)} result`, p(`<b>${esc(d.team)}</b> finished <b>#${esc(d.rank)}</b> with <b>${esc(scoreText(d))}</b>.`) + p(`<b>${esc(d.outcome)}</b>`)),
      };
    case 'tournament-reminder':
      return {
        subject: `${d.tournament} starts ${d.when}`,
        html: wrap('The tournament starts soon', p(`<b>${esc(d.tournament)}</b> starts on <b>${esc(d.when)}</b>.`) + p(`Please check in on My Team before your first match and keep your players ready, <b>${esc(d.team)}</b>.`)),
      };
    case 'match-moved':
      return {
        subject: `${d.tournament}: your match has a new time`,
        html: wrap('Your match has moved', p(`<b>${esc(d.match)}</b> (${esc(d.team)}) now starts on <b>${esc(ist(d.at))}</b>.`) + p(`Reason: ${esc(d.reason)}`) + p('Please check in again on My Team before the new time. The room details will be new too.')),
      };
    case 'match-cancelled':
      return {
        subject: `${d.tournament}: your match is cancelled`,
        html: wrap('Your match is cancelled', p(`<b>${esc(d.match)}</b> (${esc(d.team)}) is cancelled.`) + p(`Reason: ${esc(d.reason)}`) + p('If it gets a new time, you will see it on My Team and in the schedule.')),
      };
    case 'password-changed':
    case 'login-changed':
      return {
        subject: `${d.tournament}: the ${d.what ?? 'password'} of ${d.team} was changed`,
        html: wrap('Your team account was changed', p(`The <b>${esc(d.what ?? 'password')}</b> of <b>${esc(d.team)}</b> was changed on ${esc(ist(d.at))}.`) + p('If you did not make this change, please contact the organisers at once.')),
      };
    case 'complaint-update':
      return {
        subject: `${d.tournament}: answer to your complaint`,
        html: wrap('Your complaint was checked', p(`Your complaint${d.match ? ` about <b>${esc(d.match)}</b>` : ''} has been checked.`) + p(`Answer from the organisers: ${esc(d.answer)}`) + p('Please check My Team for the result.')),
      };
    default:
      throw new Error(`Unknown email template ${template}`);
  }
}
