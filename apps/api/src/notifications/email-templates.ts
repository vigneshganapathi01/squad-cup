/** Email texts (plain, simple English). Each returns a subject and HTML; values are escaped. */
const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const ist = (iso: unknown) =>
  iso ? new Date(String(iso)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST' : '';
/** Justice Arena logo from the live site (email apps cannot load it from anywhere else). The alt text shows when pictures are blocked. */
const LOGO = `<p style="margin:0 0 16px"><img src="https://www.justicearena.org/art/justice-arena.png" width="300" alt="JUSTICE ARENA" style="display:block;width:300px;max-width:100%;height:auto;border:0;color:#2ee53a;font-size:20px;font-weight:bold;letter-spacing:1px"></p>`;
const wrap = (title: string, body: string, why = 'You get this email because your team registered.') => `<!doctype html><html><body style="margin:0;background:#0f1220;font-family:Arial,Helvetica,sans-serif;color:#e8ecf5">
<div style="max-width:560px;margin:0 auto;padding:24px">${LOGO}<div style="background:#1a1f33;border:1px solid #2c3352;border-radius:8px;padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;color:#fff">${title}</h1>${body}</div>
<p style="font-size:12px;color:#8a93ad;margin-top:12px">Community Free Fire tournament. Not affiliated with Garena. ${why}</p></div></body></html>`;
const btn = (href: unknown, text: string) =>
  `<p style="margin:18px 0"><a href="${esc(href)}" style="background:#2ee53a;color:#04130a;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:6px;display:inline-block">${text}</a></p>`;
/** Older payloads hold only the label ('3'); newer ones the name ('Group 3', 'Tier 1', 'Pair 2'). */
export const groupText = (g: unknown) => (/^\d+$|^[A-Z]$/.test(String(g)) ? `Group ${g}` : String(g));
/** '41 points', or a ClashSquad score ('2 game win(s)'). */
export const scoreText = (d: Record<string, unknown>) => String(d.score ?? `${d.points} points`);
const p = (t: string) => `<p style="line-height:1.5;margin:0 0 10px">${t}</p>`;

const small = (t: string) => `<p style="color:#8a93ad;font-size:13px;line-height:1.5;margin:0 0 10px">${t}</p>`;

/** Login and password emails: Justice Arena logo on top, greeting, one button, the link as text, sign-off. */
function accountMail(m: { title: string; hello: string; lines: string[]; button?: { link: unknown; text: string; expiresAt?: unknown }; after?: string[]; why: string }) {
  const b = m.button;
  return (
    `<!doctype html><html><body style="margin:0;background:#0f1220;font-family:Arial,Helvetica,sans-serif;color:#e8ecf5">
<div style="max-width:560px;margin:0 auto;padding:24px">
${LOGO}
<div style="background:#1a1f33;border:1px solid #2c3352;border-radius:8px;padding:24px">
<h1 style="margin:0 0 14px;font-size:20px;color:#fff">${m.title}</h1>` +
    p(m.hello) +
    m.lines.map(p).join('') +
    (b ? btn(b.link, b.text) + (b.expiresAt ? small(`For your security, this link works only once and expires on ${esc(ist(b.expiresAt))}.`) : '') : '') +
    (m.after ?? []).map(p).join('') +
    (b ? small(`If the button does not work, copy this link into your browser:<br><span style="color:#7fd6f5;word-break:break-all">${esc(b.link)}</span>`) : '') +
    `<p style="line-height:1.5;margin:18px 0 0">Regards,<br><b>Team Justice Arena</b></p></div>
<p style="font-size:12px;line-height:1.5;color:#8a93ad;margin-top:12px">${m.why} This is an automatic email.<br>Community Free Fire tournament. Not affiliated with Garena.</p></div></body></html>`
  );
}
const CAPTAIN = 'You received this email because this address is registered as a team captain or manager on Justice Arena.';

const DECISION: Record<string, (team: unknown) => string> = {
  APPROVED: (t) => `${t} is approved`,
  WAITLIST: (t) => `${t} is on the waitlist`,
  REJECTED: (t) => `${t} was not accepted`,
  WITHDRAWN: (t) => `${t} has been withdrawn`,
};

export function renderEmail(template: string, d: Record<string, unknown>): { subject: string; html: string } {
  switch (template) {
    case 'team-registered':
      return {
        subject: `Justice Arena: ${d.teamName} is registered (Team ID ${d.code})`,
        html: wrap(
          'Your team is registered',
          p(`<b>${esc(d.teamName)}</b> is registered for <b>${esc(d.tournament)}</b>.`) +
            p(`Team ID: <b>${esc(d.code)}</b>${d.slotNo ? ` · Slot ${esc(d.slotNo)}` : ''} · Status: ${esc(String(d.status).toLowerCase())}`) +
            // A manager's next team: the login exists already. (A sent email has its link blanked, but it is never built again.)
            (d.link
              ? (d.managerCode
                  ? p(`Your Manager ID: <b>${esc(d.managerCode)}</b>`) +
                    p('You are the manager of this team. Set your manager password to log in on My Team (your email or Manager ID + password). One login shows all your teams.') +
                    btn(d.link, 'Set manager password')
                  : p('Set your team password to log in on My Team (registered email or Team ID + password):') + btn(d.link, 'Set team password')) +
                p(`<span style="color:#8a93ad;font-size:13px">This link works once, until ${esc(ist(d.expiresAt))}.</span>`)
              : p(`Log in on My Team with your Manager ID <b>${esc(d.managerCode)}</b> (or your email) and the password you already have. This team is now in your list.`)),
        ),
      };
    case 'reset-password':
      return {
        subject: `Justice Arena: Reset your ${d.managerCode ? `manager password (${d.managerCode})` : `team password (${d.teamName})`}`,
        html: accountMail({
          title: `Reset your ${d.managerCode ? 'manager' : 'team'} password`,
          hello: 'Hello,',
          lines: [
            d.managerCode
              ? `We received a request to reset the password for your manager login (Manager ID <b>${esc(d.managerCode)}</b>).`
              : `We received a request to reset the password for your team <b>${esc(d.teamName)}</b> (Team ID <b>${esc(d.code)}</b>).`,
            'Click the button below to choose a new password.',
          ],
          button: { link: d.link, text: 'Choose a new password', expiresAt: d.expiresAt },
          after: ['If you did not request this, you can ignore this email. Your current password will stay the same. Please do not share this link with anyone.'],
          why: CAPTAIN,
        }),
      };
    case 'admin-login':
      return {
        subject: 'Justice Arena: Your admin login',
        html: accountMail({
          title: 'Your admin login',
          hello: `Hello ${esc(d.name)},`,
          lines: [
            'You have been given admin access to Justice Arena. Use these details to sign in:',
            `Admin ID: <b>${esc(d.code)}</b><br>Email: <b>${esc(d.email)}</b><br>Password: <b style="font-family:Consolas,Menlo,monospace">${esc(d.tempPassword)}</b>`,
            'When you sign in for the first time, you will be asked to choose your own password.',
          ],
          button: { link: d.loginUrl, text: 'Open the staff login' },
          after: ['Please do not share these details with anyone. If you were not expecting this email, please ignore it.'],
          why: 'You received this email because the Justice Arena super admin gave this address an admin login.',
        }),
      };
    case 'staff-reset-password':
      return {
        subject: 'Justice Arena: Reset your staff password',
        html: accountMail({
          title: 'Reset your staff password',
          hello: 'Hello,',
          lines: ['We received a request to reset the password for your Justice Arena staff login.', 'Click the button below to choose a new password.'],
          button: { link: d.link, text: 'Choose a new password', expiresAt: d.expiresAt },
          after: ['If you did not request this, you can ignore this email. Your current password will stay the same. Please do not share this link with anyone.'],
          why: 'You received this email because this address has a staff login on Justice Arena.',
        }),
      };
    case 'set-password':
      if (d.managerCode)
        return {
          subject: `Justice Arena: Set your manager password (Manager ID ${d.managerCode})`,
          html: accountMail({
            title: 'Set your manager password',
            hello: 'Hello,',
            lines: [
              `You are registered as a team manager for <b>${esc(d.tournament)}</b>. Your Manager ID is <b>${esc(d.managerCode)}</b>.`,
              'Click the button below to set your password. You can then log in on the My Team page with your email or Manager ID and see all your teams.',
            ],
            button: { link: d.link, text: 'Set manager password', expiresAt: d.expiresAt },
            after: ['Please do not share this link with anyone.'],
            why: CAPTAIN,
          }),
        };
      if (!d.teamName)
        return {
          subject: 'Justice Arena: Set your password',
          html: accountMail({ title: 'Set your password', hello: 'Hello,', lines: ['Click the button below to set your Justice Arena password.'], button: { link: d.link, text: 'Set password', expiresAt: d.expiresAt }, why: 'You received this email because an account was made for this address on Justice Arena.' }),
        };
      return {
        subject: `Justice Arena: Set your team password (${d.teamName}, Team ID ${d.code})`,
        html: accountMail({
          title: 'Set your team password',
          hello: 'Hello,',
          lines: [
            `Your team <b>${esc(d.teamName)}</b> (Team ID <b>${esc(d.code)}</b>) is registered for <b>${esc(d.tournament)}</b>.`,
            'Click the button below to set your team password. You can then log in on the My Team page with your registered email or Team ID and this password.',
          ],
          button: { link: d.link, text: 'Set team password', expiresAt: d.expiresAt },
          after: ['Please do not share this link with anyone.'],
          why: CAPTAIN,
        }),
      };
    case 'team-decision': {
      const s = String(d.status);
      const line =
        s === 'APPROVED' ? `is <b>approved</b>${d.slotNo ? ` for slot ${esc(d.slotNo)}` : ''}. You will get your group and match times by email and on My Team.` :
        s === 'WAITLIST' ? 'is on the <b>waitlist</b>. You get a slot if a registered team drops out.' :
        s === 'REJECTED' ? 'was <b>not accepted</b>.' :
        s === 'WITHDRAWN' ? 'has been <b>withdrawn</b>.' : `is now ${esc(s.toLowerCase())}.`;
      return {
        subject: `Justice Arena: ${DECISION[s] ? DECISION[s](d.teamName) : `Update for ${d.teamName}`}`,
        html: wrap('Registration update', small(esc(d.tournament)) + p(`Your team <b>${esc(d.teamName)}</b> (${esc(d.code)}) ${line}`) + (d.note ? p(`Note from the organiser: ${esc(d.note)}`) : '')),
      };
    }
    case 'wildcard-invite':
      return { subject: `Justice Arena: You are invited to ${d.tournament} as a Wild Card`, html: wrap('Wild Card invite', p(`You are invited to play <b>${esc(d.tournament)}</b> as a Wild Card team.`) + btn(d.link, 'Register your team') + p('<span style="color:#8a93ad;font-size:13px">This link is for your team only. Do not share it.</span>')) };
    case 'stage-group':
      return {
        subject: `Justice Arena: Your group for ${d.stage} is ${groupText(d.group)}`,
        html: wrap(`${esc(d.stage)}: your group`, small(esc(d.tournament)) + p(`<b>${esc(d.team)}</b> plays in <b>${esc(groupText(d.group))}</b>, slot <b>${esc(d.slot)}</b>.`) + p(`First match: <b>${esc(ist(d.firstMatch))}</b>.`) + p('Check in on My Team before every match. The room ID and password appear there 15 minutes before the start. Never share them.')),
      };
    case 'stage-result':
      return {
        subject: `Justice Arena: ${d.stage} result for ${d.team}`,
        html: wrap(`${esc(d.stage)} result`, small(esc(d.tournament)) + p(`<b>${esc(d.team)}</b> finished <b>#${esc(d.rank)}</b> with <b>${esc(scoreText(d))}</b>.`) + p(`<b>${esc(d.outcome)}</b>`)),
      };
    case 'tournament-reminder':
      return {
        subject: `Justice Arena: ${d.tournament} starts ${d.when}`,
        html: wrap('The tournament starts soon', p(`<b>${esc(d.tournament)}</b> starts on <b>${esc(d.when)}</b>.`) + p(`Please check in on My Team before your first match and keep your players ready, <b>${esc(d.team)}</b>.`)),
      };
    case 'match-moved':
      return {
        subject: 'Justice Arena: Your match has a new time',
        html: wrap('Your match has moved', small(esc(d.tournament)) + p(`<b>${esc(d.match)}</b> (${esc(d.team)}) now starts on <b>${esc(ist(d.at))}</b>.`) + p(`Reason: ${esc(d.reason)}`) + p('Please check in again on My Team before the new time. The room details will be new too.')),
      };
    case 'match-cancelled':
      return {
        subject: 'Justice Arena: Your match is cancelled',
        html: wrap('Your match is cancelled', small(esc(d.tournament)) + p(`<b>${esc(d.match)}</b> (${esc(d.team)}) is cancelled.`) + p(`Reason: ${esc(d.reason)}`) + p('If it gets a new time, you will see it on My Team and in the schedule.')),
      };
    case 'password-changed':
    case 'login-changed':
      return {
        subject: d.managerCode ? `Justice Arena: Your manager password was changed (${d.managerCode})` : `Justice Arena: Your team ${d.what ?? 'password'} was changed (${d.team})`,
        html: accountMail({
          title: d.managerCode ? 'Your manager password was changed' : `Your team ${esc(d.what ?? 'password')} was changed`,
          hello: 'Hello,',
          lines: [
            d.managerCode ? `The password for your manager login <b>${esc(d.managerCode)}</b> was changed on <b>${esc(ist(d.at))}</b>.` : `The ${esc(d.what ?? 'password')} for your team <b>${esc(d.team)}</b> was changed on <b>${esc(ist(d.at))}</b>.`,
            'If you made this change, you do not need to do anything.',
            'If you did not make this change, please contact the organisers immediately.',
          ],
          why: CAPTAIN,
        }),
      };
    case 'complaint-update':
      return {
        subject: 'Justice Arena: Answer to your complaint',
        html: wrap('Your complaint was checked', small(esc(d.tournament)) + p(`Your complaint${d.match ? ` about <b>${esc(d.match)}</b>` : ''} has been checked.`) + p(`Answer from the organisers: ${esc(d.answer)}`) + p('Please check My Team for the result.')),
      };
    default:
      throw new Error(`Unknown email template ${template}`);
  }
}
