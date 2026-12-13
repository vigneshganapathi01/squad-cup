// Squad Cup prototype: all data lives in this browser (localStorage).
const E = window.Engine;
const KEY = 'squadcup-v1', SKEY = 'squadcup-session';
const MAPS = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra', 'Bermuda Remastered'];

// ---------- storage ----------
function fresh() {
  return { settings: { name: 'Justice Cup Season 2', slots: 252, wildCards: 12, regOpen: true, regCloses: '2026-12-20', prize: '₹50,000', organiser: 'DJ Esports', startDate: '2026-12-27' },
    teams: [], seq: 0, stages: [], log: [], complaints: [], groupLinks: {}, notifications: [], wcInvites: [], subRequests: [] };
}
let S = (window.Cloud && Cloud.on) ? fresh() : (load(KEY) || fresh());
S.groupLinks = S.groupLinks || {}; S.notifications = S.notifications || []; S.wcInvites = S.wcInvites || []; S.subRequests = S.subRequests || [];
S.settings = Object.assign(fresh().settings, S.settings);
let session = load(SKEY) || { role: null, teamCode: null };
function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function save() {
  try { if (!Cloud.on) localStorage.setItem(KEY, JSON.stringify(S)); localStorage.setItem(SKEY, JSON.stringify(session)); } catch { toast('Could not save in this browser'); }
  if (Cloud.on) Cloud.sync();
}
// ---------- WhatsApp hybrid: captain messages ----------
// Every message is queued here, shown in the team portal (fallback) and sent to the captain from the WhatsApp tab.
function notify(teamId, type, ref, text) {
  if (S.settings.notifyPaused) return;
  const key = type + '|' + teamId + '|' + ref;
  if (S.notifications.some(n => n.key === key)) return;   // duplicate-send protection
  // A knocked-out team gets its last message (eliminated) and then no more match updates.
  if (!['eliminated', 'sub', 'complaint', 'password', 'login'].includes(type) && teamOut(teamId)) return;
  S.notifications.unshift({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), key, teamId, type, text, status: 'queued', at: new Date().toISOString() });
}
// Knocked out = in a finished (not final) stage and not among its qualifiers.
const teamOut = id => S.stages.some(s => s.status === 'done' && !s.final && (s.qualified || []).length && units(s).some(u => u.teamIds.includes(id)) && !s.qualified.includes(id));

// ---------- WhatsApp message templates (Meta) ----------
// Each message the site makes follows one template that Meta approves once. {{1}}, {{2}} … are filled per team.
// use: 'site' = the site makes it now · 'server' = the database sends it · 'later' = needs a feature or job not built yet.
const WA_LINK = 'https://www.justicearena.org/#/my-team';
const WA_TPL = {
  team_registered: { cat: 'Utility', use: 'server', type: 'registered', when: 'Right after a team registers (sent by the database)', btn: 'Open My Team',
    body: 'Hi {{1}}, your team {{2}} is registered for {{3}}. Your Team ID is {{4}}. Please check your email inbox and watch My Team for your registration status.',
    alt: 'Hi {{1}}, your team registration for {{2}} is received. Please check your email for your login details.' },
  team_approved: { cat: 'Utility', use: 'site', type: 'approved', when: 'Admin approves the team (Teams → Approve)', btn: 'Open My Team',
    body: 'Hi {{1}}, your team {{2}} is approved for {{3}}. Your Team ID is {{4}} and your slot number is {{5}}. Please watch My Team for your group and match times.',
    alt: 'Hi {{1}}, your team {{2}} is approved. Please check My Team for your group and match times.' },
  tournament_reminder: { cat: 'Utility', use: 'site', type: 'tstart', when: 'Day before the tournament starts (button below)', btn: 'Open My Team',
    body: 'Hi {{1}}, this is a reminder that {{2}} starts on {{3}} at {{4}}. Please check in on My Team before your first match and keep your players ready.',
    alt: 'Hi {{1}}, your tournament starts on {{2}}. Please check My Team for your match times.' },
  stage_group: { cat: 'Utility', use: 'site', type: 'group', when: 'A stage is published (Stages & groups → Publish)', btn: 'View groups', url: '#/groups',
    body: 'Hi {{1}}, your team is in {{2}} for {{3}}, slot {{4}}. Your first match starts on {{5}} at {{6}}. Please check in on My Team before each match.',
    alt: 'Hi {{1}}, your group for {{2}} is ready. Please check My Team for your group and match times.' },
  match_reminder: { cat: 'Utility', use: 'site', type: 'reminder', when: 'About 1 hour before a match (button below)', btn: 'Open My Team',
    body: 'Hi {{1}}, your next match, {{2}}, starts today at {{3}} on the {{4}} map. Please check in on My Team now. Room details will be shared before the start.',
    alt: 'Hi {{1}}, your next match starts today at {{2}}. Please check in on My Team now.' },
  match_room: { cat: 'Utility', use: 'site', type: 'room', when: 'Room panel → Release room (only checked-in teams)',
    body: 'Hi {{1}}, the Free Fire custom room for {{2}} is open. Room ID: {{3}}. Room entry: {{4}}. Please sit in slot {{5}} and be ready before the match starts.',
    alt: 'Hi {{1}}, the room for your match is ready. Please open My Team to see the room details.' },
  match_rescheduled: { cat: 'Utility', use: 'later', type: 'moved', when: 'A match is moved to a new time (needs a "Move match" button)', btn: 'View matches', url: '#/schedule',
    body: 'Hi {{1}}, your match {{2}} has moved to {{3}} at {{4}}. The reason is: {{5}}. Please see the full schedule on the website.',
    alt: 'Hi {{1}}, the time of your match has changed. Please check My Team for the new schedule.' },
  match_cancelled: { cat: 'Utility', use: 'later', type: 'cancelled', when: 'A match is cancelled (needs a "Cancel match" button)', btn: 'View matches', url: '#/schedule',
    body: 'Hi {{1}}, your match {{2}} is cancelled. The reason is: {{3}}. The new time will be shown in the schedule on the website.',
    alt: 'Hi {{1}}, one of your matches is cancelled. Please check My Team for the new time.' },
  match_result: { cat: 'Utility', use: 'site', type: 'mresult', when: 'A match result is approved (Results or Upload screenshots)', btn: 'View standings',
    body: 'Hi {{1}}, the result for {{2}} is published. You placed {{3}} with {{4}} kills for a total of {{5}} points. See the full table on the website.',
    alt: 'Hi {{1}}, the result of your match is published. Please check the website for the full table.' },
  stage_standings: { cat: 'Utility', use: 'site', type: 'result', when: 'Stage finished: teams that go through, and the Grand Final', btn: 'View standings',
    body: 'Hi {{1}}, the results for {{2}} are complete. You finished in position {{3}} in {{4}} with {{5}} points. Your status: {{6}}. See the full standings on the website.',
    alt: 'Hi {{1}}, the stage results are published. Please check the website for the full standings.' },
  team_eliminated: { cat: 'Utility', use: 'site', type: 'eliminated', when: 'Stage finished: knocked-out teams (their last tournament message)', btn: 'View standings',
    body: 'Hi {{1}}, your {{2}} run has ended. You finished in position {{3}} in {{4}} with {{5}} points. Thank you for playing, it was a great fight. We will keep you updated about our next tournament.',
    alt: 'Hi {{1}}, your {{2}} run has ended. You finished in position {{3}}. Thank you for taking part.' },
  substitute_update: { cat: 'Utility', use: 'site', type: 'sub', when: 'Admin decides a substitute request', btn: 'Open My Team',
    body: 'Hi {{1}}, your substitute request ({{2}} out, {{3}} in) is {{4}}. Note from the organisers: {{5}}. Please check My Team for your current players.',
    alt: 'Hi {{1}}, your substitute request has been decided. Please check My Team for your current players.' },
  password_changed: { cat: 'Utility', use: 'later', type: 'password', when: 'Team password changed (sent by the database)',
    body: 'Hi {{1}}, the settings of your team account were updated on {{2}}. If you did not make this change, please contact the organisers and check My Team.',
    alt: 'Hi {{1}}, your team account was updated on {{2}}. If you did not make this change, please contact the organisers.' },
  login_details_changed: { cat: 'Utility', use: 'later', type: 'login', when: 'Captain email or mobile changed (sent by the database, also to the old number)',
    body: 'Hi {{1}}, the {{2}} on your team account was updated on {{3}}. If you did not make this change, please contact the organisers and check My Team.',
    alt: 'Hi {{1}}, your team account details were updated on {{2}}. If you did not make this change, please contact the organisers.' },
  next_tournament: { cat: 'Marketing', use: 'later', type: 'next', when: 'Admin announces the next tournament (only captains who opted in to news)', btn: 'Register now',
    body: 'Hi {{1}}, thank you for playing {{2}}. Our next tournament, {{3}}, opens for registration on {{4}}. Tap below to see the details and register your squad.',
    alt: 'Hi {{1}}, our next tournament opens for registration on {{2}}. Tap below to see the details.' },
  complaint_update: { cat: 'Utility', use: 'site', type: 'complaint', when: 'Admin answers a result complaint', btn: 'Open My Team',
    body: 'Hi {{1}}, your result complaint about {{2}} has been checked. The answer from the organisers: {{3}}. Please check My Team for the result.',
    alt: 'Hi {{1}}, your result complaint has been checked. Please check My Team for the answer.' }
};
// Meta refuses empty values and values with new lines, tabs or 4+ spaces.
const waVal = v => String(v == null || v === '' ? '-' : v).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim() || '-';
const waFill = (name, params) => WA_TPL[name].body.replace(/\{\{(\d+)\}\}/g, (_, i) => waVal(params[i - 1]));
// Queue a message from a template: the text is the filled template, so what the admin sees is exactly what the captain gets.
function notifyT(teamId, ref, name, params) { notify(teamId, WA_TPL[name].type, ref, waFill(name, params)); }
const waTplOfType = type => Object.keys(WA_TPL).find(k => WA_TPL[k].type === type) || '';
const fmtDay = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const captainName = t => t?.players?.[0]?.name || t?.name || '';
const matchLabel = (st, g, m) => `${st.name} · ${gName(st, g)} · Match ${m.no}`;
const placePts = p => [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0][p - 1] || 0;
// Tell each team its result once a match result is approved (battle royale matches).
function notifyMatchResult(m) {
  const f = findMatch(m.id); if (!f || f.st.kind === 'cs' || !m.results) return;
  Object.entries(m.results).forEach(([id, r]) => { if (r.noShow) return;
    notifyT(id, m.id, 'match_result', [team(id)?.name, matchLabel(f.st, f.g, m), '#' + r.place, r.kills || 0, placePts(r.place) + (r.kills || 0)]); });
}
const linkKey = (stage, g) => stage.index + '|' + g.label;
const waUrl = (mobile, text) => 'https://wa.me/91' + mobile + '?text=' + encodeURIComponent(text);
function log(action, what) { S.log.unshift({ at: new Date().toISOString(), who: session.role || 'public', action, what, _new: true }); S.log = S.log.slice(0, 500); }

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = document.getElementById('app');
const team = id => S.teams.find(t => t.id === id);
const COLORS = ['#ff7a1a', '#5b8cff', '#2fbf71', '#ef5350', '#f2b230', '#b86bff', '#18b7c9', '#ff5fa2'];
function avatar(t, size = 22) {
  if (!t) return '';
  // Only real image data is ever used as a logo (blocks script injection through the logo field).
  if (t.logo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t.logo)) return `<img class="av" src="${esc(t.logo)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
  const ini = t.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const c = COLORS[[...t.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
  const ic = teamIcon(t.name);
  if (ic) return `<span class="av av-ic" role="img" aria-label="${esc(ini)}" style="width:${size}px;height:${size}px;background:${c};color:${c};--tc:${c}"><svg viewBox="0 0 512 512" aria-hidden="true"><use href="art/team-icons.svg#ti-${ic}"/></svg></span>`;
  // no emblem for this name: an A–Z letter badge (team colour tile, big slashed letter)
  const letter = (t.name.toUpperCase().match(/[A-Z]/) || ['?'])[0];
  return `<span class="av av-letter" role="img" aria-label="${esc(ini)}" style="width:${size}px;height:${size}px;background:${c};--tc:${c};font-size:${Math.round(size * .66)}px"><b>${letter}</b></span>`;
}
// UI only: pick a placeholder emblem (art/team-icons.svg, game-icons.net CC BY 3.0) from a word in the team name.
const TEAM_ICONS = ['thunder', 'blaze', 'cobra', 'storm', 'ghost', 'rider', 'titan', 'wolf', 'venom', 'hawk', 'viper', 'joker', 'shadow', 'phoenix', 'raptor', 'falcon', 'rogue', 'inferno', 'fury', 'spartan', 'kraken', 'nova', 'reaper', 'panther', 'sniper', 'dragon', 'bullet', 'ninja', 'legend', 'alpha', 'warriors'];
function teamIcon(name) {
  const words = String(name || '').toLowerCase().split(/\s+/).map(w => w.replace(/s$/, ''));
  for (const w of words) { const k = TEAM_ICONS.find(i => i === w || i === w + 's'); if (k) return k; }
  return null;
}
const tname = id => { const t = team(id); return t ? `<span class="tn">${avatar(t)}<span>${esc(t.name)}</span>${t.entry === 'WC' ? ' <span class="badge b-wc">WC</span>' : ''}</span>` : '?'; };
// UI only: a team's animation theme from a word in its name (fire, storm, frost …), shown as a tag and as a row effect
// on the leaderboards. Teams whose name has none of these words keep the plain violet effect.
const TEAM_FX = {
  ember: { tag: 'Fire', words: ['fire', 'blaze', 'inferno', 'flame', 'burn', 'phoenix', 'fury', 'dragon', 'lava', 'heat', 'hell', 'rage', 'magma', 'ember'],
    icon: 'M12 2s5 4.5 5 10a5 5 0 0 1-10 0c0-3 2-4.5 2-4.5s0 2.5 2 3.5c0-4 1-9 1-9z' },
  storm: { tag: 'Storm', words: ['thunder', 'storm', 'bolt', 'lightning', 'volt', 'shock', 'flash', 'strike', 'spark', 'nova', 'tempest', 'cyclone'],
    icon: 'M13 2 4 14h7l-1 8 9-12h-7z' },
  frost: { tag: 'Frost', words: ['ice', 'frost', 'snow', 'winter', 'freeze', 'frozen', 'cold', 'blizzard', 'glacier', 'arctic', 'polar'],
    icon: 'M12 2v20M4.9 6.5l14.2 11M19.1 6.5 4.9 17.5M9 4l3 2 3-2M9 20l3-2 3 2' },
  venom: { tag: 'Venom', words: ['venom', 'viper', 'cobra', 'snake', 'toxic', 'poison', 'python', 'scorpion', 'acid', 'mamba'],
    icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z' },
  void: { tag: 'Shadow', words: ['shadow', 'ghost', 'dark', 'night', 'phantom', 'void', 'reaper', 'soul', 'demon', 'ninja', 'rogue', 'death', 'specter', 'owl', 'owls'],
    icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z' },
  royal: { tag: 'Royal', words: ['king', 'royal', 'crown', 'legend', 'queen', 'emperor', 'empire', 'gold', 'golden', 'elite', 'champion', 'titan', 'spartan', 'warrior'],
    icon: 'M3 8l4 4 5-7 5 7 4-4-2 11H5z' },
  grid: { tag: 'Cyber', words: ['cyber', 'tech', 'pixel', 'neon', 'glitch', 'digital', 'matrix', 'robo', 'bot', 'byte', 'esports', 'gaming'],
    icon: 'M7 7h10v10H7zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3' },
  beast: { tag: 'Beast', words: ['wolf', 'hawk', 'falcon', 'raptor', 'panther', 'kraken', 'tiger', 'lion', 'eagle', 'shark', 'beast', 'bull', 'bear', 'claw', 'fang', 'army'],
    icon: 'M6 4c2 5 2 11-1 16M11 3c2 5 2 12-1 18M16 4c2 5 2 11-1 16' }
};
function teamFx(name) {
  const words = String(name || '').toLowerCase().split(/[^a-z]+/).filter(Boolean).map(w => w.replace(/s$/, ''));
  for (const w of words) for (const [k, fx] of Object.entries(TEAM_FX)) if (fx.words.some(x => x === w || x === w + 's' || x.replace(/s$/, '') === w)) return k;
  // No theme word in the name: a "random" theme picked from the name itself, so a team always keeps the same one.
  const keys = Object.keys(TEAM_FX), h = [...String(name || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return name ? keys[h % keys.length] : '';
}
// Team name for the leaderboards: emblem, name and the theme tag.
const tnameFx = id => { const t = team(id), k = t && teamFx(t.name); if (!k) return tname(id);
  return tname(id).replace(/<\/span>$/, ` <span class="fxtag fx-${k}" title="${TEAM_FX[k].tag} team"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TEAM_FX[k].icon}"/></svg><b>${TEAM_FX[k].tag}</b></span></span>`); };
const fxClass = id => { const t = team(id), k = t && teamFx(t.name); return k ? ' fx fx-' + k : ''; };
const slotTeams = () => S.teams.filter(t => t.entry === 'SLOT');
const usedSlots = () => slotTeams().filter(t => t.status === 'pending' || t.status === 'approved').length;
const maskMobile = m => m ? m.slice(0, 2) + 'xxxxxx' + m.slice(-2) : '';
// ---------- in-page "Are you sure?" and "type a reply" boxes ----------
// Some browsers and embedded views (like the app's preview pane) block window.confirm/prompt: they return "Cancel" at once
// without showing anything, so the button seemed to do nothing. These boxes are part of the page instead. The action asks
// first (the box opens and the action stops); OK runs the same button or form again, now with the answer.
function confirmed(el, msg) {
  if (el && el.dataset.askOk === '1') { delete el.dataset.askOk; return true; }
  openAsk({ el, msg }); return false;
}
function askText(el, msg, def) {
  if (el && el.dataset.askAns !== undefined) { const a = el.dataset.askAns; delete el.dataset.askAns; return a; }
  openAsk({ el, msg, input: true, def: def || '' }); return null;
}
function showInfo(msg) { openAsk({ msg, info: true }); }
function openAsk(o) {
  document.querySelector('.ask-pop')?.remove();
  const box = document.createElement('div'); box.className = 'ask-pop'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.innerHTML = `<div class="card"><p>${esc(o.msg).replace(/\n/g, '<br>')}</p>${o.input ? `<textarea rows="3" aria-label="Your reply">${esc(o.def)}</textarea>` : ''}
    <div class="row">${o.info ? '' : '<button type="button" class="btn ghost" data-ask="no">Cancel</button>'}<button type="button" class="btn" data-ask="yes">OK</button></div></div>`;
  const done = yes => { box.remove(); document.removeEventListener('keydown', key, true);
    if (!yes || o.info || !o.el) return;
    if (o.input) o.el.dataset.askAns = box.querySelector('textarea').value; else o.el.dataset.askOk = '1';
    if (o.el.tagName === 'FORM') o.el.requestSubmit(); else o.el.click(); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
  box.addEventListener('click', e => { const b = e.target.closest('[data-ask]'); if (b) { e.stopPropagation(); done(b.dataset.ask === 'yes'); } else if (e.target === box) done(false); });
  document.addEventListener('keydown', key, true);
  document.body.appendChild(box); (box.querySelector('textarea') || box.querySelector('[data-ask=yes]')).focus();
}
let toastTimer;
function toast(msg) { const el = document.getElementById('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600); }
function statusBadge(s) {
  const m = { pending: 'b-warn', approved: 'b-ok', rejected: 'b-bad', waitlist: 'b-warn', withdrawn: 'b-bad' };
  return `<span class="badge ${m[s] || ''}">${esc(s)}</span>`;
}
function nextCode() { if (Cloud.on) return null; // the database assigns Team IDs online
  S.seq++; return 'FF-' + String(S.seq).padStart(4, '0'); }
function allPlayers(exceptId) { return S.teams.filter(t => t.id !== exceptId && t.status !== 'rejected' && t.status !== 'withdrawn').flatMap(t => t.players.concat(t.subs || [])); }
// Team passwords in the offline demo (the online site keeps them in the database). System passwords are temporary.
const genPass = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; return Array.from({ length: 10 }, () => a[Math.floor(Math.random() * a.length)]).join(''); };
function demoSetPass(t, pw, by) { t.pass = pw; t.passBy = by; t.passAt = new Date().toISOString(); t.mustChange = by !== 'team'; }
const pwInfo = t => Cloud.on ? Cloud.passwords[t.id] : t.pass ? { password: t.pass, set_by: t.passBy, set_at: t.passAt } : null;
// "ff 1", "FF0001", "ff-0001" → "FF-0001". null if it is not a Team ID.
const normCode = v => { const m = String(v || '').toUpperCase().replace(/\s/g, '').match(/^FF-?(\d{1,6})$/); return m ? 'FF-' + String(Number(m[1])).padStart(4, '0') : null; };
// A team registered or logged in on this device: only then the site shows the My Team button.
const hasTeam = () => !!(session.myTeam || session.teamCode || session.teamToken);
// Errors in a team's players that were already there before this edit (e.g. a name clash from old data) don't block saving.
function newTeamErrors(t, data, names) {
  const before = new Set(E.validateTeam({ name: t.name, players: t.players, subs: t.subs || [] }, allPlayers(t.id), names));
  return E.validateTeam(data, allPlayers(t.id), names).filter(e => !before.has(e));
}
// Redraw the page but keep what was typed in a form (used when a form shows an error).
function rerenderKeeping(form) {
  const sel = 'form[data-form="' + form.dataset.form + '"]' + ['m', 'id'].filter(k => form.dataset[k]).map(k => `[data-${k}="${form.dataset[k]}"]`).join('');
  const vals = [...form.elements].filter(e => e.name && e.type !== 'file' && e.type !== 'hidden').map(e => [e.name, /checkbox|radio/.test(e.type) ? e.checked : e.value, e.type]);
  render();
  const f2 = document.querySelector(sel); if (!f2) return;
  vals.forEach(([n, v, ty]) => { const e = f2.elements[n]; if (!e || !e.tagName) return; if (/checkbox|radio/.test(ty)) e.checked = v; else e.value = v; });
}

function makeTeam(data, entry, source) {
  const t = { id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), code: nextCode(), name: data.name.trim(),
    logo: data.logo || null, players: data.players, captainMobile: data.players[0].mobile, entry, source, createdAt: new Date().toISOString(), status: 'pending', slotNo: null, waOptIn: !!data.waOptIn, subs: data.subs || [] };
  if (entry === 'SLOT') {
    if (usedSlots() < S.settings.slots) t.slotNo = freeSlotNo(); else t.status = 'waitlist';
  } else t.status = 'approved';
  S.teams.push(t);
  return t;
}
function freeSlotNo() {
  const taken = new Set(slotTeams().filter(t => t.slotNo && (t.status === 'pending' || t.status === 'approved')).map(t => t.slotNo));
  for (let i = 1; i <= S.settings.slots; i++) if (!taken.has(i)) return i;
  return null;
}
function promoteWaitlist() {
  while (usedSlots() < S.settings.slots) {
    const w = slotTeams().filter(t => t.status === 'waitlist').sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    if (!w) break;
    w.status = 'pending'; w.slotNo = freeSlotNo(); log('Waitlist promoted', w.name + ' → slot ' + w.slotNo);
  }
}

// ---------- stage logic using actual data ----------
const curStage = () => S.stages[S.stages.length - 1];
// A match needs nothing more: result approved, or a ClashSquad game not needed because its pair was already decided.
const mDone = m => m.resultStatus === 'approved' || m.resultStatus === 'skipped';
const groupResults = g => g.matches.filter(m => m.resultStatus === 'approved' && m.results).map(m => m.results);
const wcTeams = () => S.teams.filter(t => t.entry === 'WC' && t.status === 'approved');
const wcJoined = () => S.stages.some(s => s.wcJoin > 0);
function approvedSlotCount() { return slotTeams().filter(t => t.status === 'approved').length; }
// Visitors can't see Wild Card teams before they play, so public pages plan with the configured number.
const wcPlanned = () => (Cloud.on && !Cloud.role) ? S.settings.wildCards : wcTeams().length;
// Wild Cards are optional: the admin turns them on (how many: a multiple of 12) or off (0) in Settings → Format.
const wcOn = () => (Number(S.settings.wildCards) || 0) > 0;
// ---------- roadmap templates (fixed stages; the admin edits Total, Qualified and MT per stage) ----------
const tplOn = () => !!(S.settings.template && E.TEMPLATES[S.settings.template]);
const tplDef = () => E.TEMPLATES[S.settings.template];
const tplRows = (counts = S.settings.tplCounts) => E.tplPlan(tplDef(), counts);
const tplLockedKeys = () => new Set(S.stages.map(st => st.tpl).filter(Boolean));
const tplDoneKeys = () => new Set(S.stages.filter(st => st.tpl && st.status === 'done').map(st => st.tpl));
// Standing units of a stage: the 3 groups of a paired stage (their lobbies are st.groups), otherwise the groups themselves.
const units = st => st.pools || st.groups;
const unitSize = st => st.unitSize || E.GROUP_SIZE;
const liveStages = () => S.stages.filter(s => s.status === 'published');
const stageByKey = k => S.stages.find(x => x.tpl === k);
// The lobbies a paired group plays in (each lobby is two groups together).
const lobbiesOf = (st, u) => st.pools && st.pools.includes(u) ? st.groups.filter(g => g.teamIds.some(id => u.teamIds.includes(id))) : [u];
// Approved Wild Card teams not yet placed in any stage (registration order).
const placedIds = () => new Set(S.stages.flatMap(st => [...units(st).flatMap(u => u.teamIds), ...(st.wcTray || [])]));
const unplacedWc = () => { const done = placedIds(); return wcTeams().filter(t => !done.has(t.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); };
// Wild Card invites close once every stage they join exists (templates) or once they have joined (other formats).
const wcClosed = () => tplOn() ? tplRows().every(r => !(r.wcJoin > 0) || stageByKey(r.key)) : wcJoined();
// ---------- the bracket: set by the admin as team counts ----------
// Every group has exactly 12 teams. The admin sets Total slots (Stage 1) and how many teams enter each later stage
// (S.settings.path, multiples of 12, the last = Grand Final 12) plus the stage the Wild Cards join (S.settings.wcStage).
// Groups = teams ÷ 12. Qualifiers = Top N of every group + the best next-placed teams to reach the count (E.planPath).
// Ready-made formats fill the team counts (keep about stage1Top/12 of the teams after Stage 1, laterTop/12 after that).
const FORMATS = {
  standard: { label: 'Standard (about Top 8, then Top 6) · MT 6 · Final MT 12', stage1Top: 8, laterTop: 6, matchesPerStage: 6, finalMatches: 12, finalMode: 'normal' },
  quick: { label: 'Quick (about Top 6, then Top 4) · MT 4 · Final MT 8', stage1Top: 6, laterTop: 4, matchesPerStage: 4, finalMatches: 8, finalMode: 'normal' },
  long: { label: 'Long (about Top 9, then Top 8) · MT 8 · Final MT 12', stage1Top: 9, laterTop: 8, matchesPerStage: 8, finalMatches: 12, finalMode: 'normal' },
  rush: { label: 'Champion Rush final (about Top 8, then Top 6) · MT 6 · Final MT 12', stage1Top: 8, laterTop: 6, matchesPerStage: 6, finalMatches: 12, finalMode: 'rush' },
};
const FORMAT_KEYS = ['stage1Top', 'laterTop', 'matchesPerStage', 'finalMatches', 'finalMode'];
// The saved team counts, or (older data, nothing saved yet) the ones the chosen format suggests.
function bracket(s = S.settings) {
  if (Array.isArray(s.path) && s.path.length) return { path: s.path.map(Number), wcStage: Number(s.wcStage) || 0 };
  return E.suggestPath(s.slots, Number(s.wildCards) || 0, Number(s.stage1Top) || E.STAGE1_TOP, Number(s.laterTop) || E.LATER_TOP);
}
const presetPath = (f, s = S.settings) => E.suggestPath(s.slots, Number(s.wildCards) || 0, f.stage1Top, f.laterTop);
function formatOf(s) {
  if (s.template && E.TEMPLATES[s.template]) return 'tpl:' + s.template;
  const b = bracket(s), same = (x, y) => x.path.join() === y.path.join() && x.wcStage === y.wcStage;
  return Object.keys(FORMATS).find(k => { const f = FORMATS[k];
    const m = stageMatches(s);
    return same(b, presetPath(f, s)) && m.slice(0, -1).every(v => v === f.matchesPerStage) && m[m.length - 1] === f.finalMatches && f.finalMode === (s.finalMode === 'rush' ? 'rush' : 'normal'); }) || 'custom';
}
const formatSelect = (s, name) => `<select name="${name}" data-act="preset">${Object.entries(FORMATS).map(([k, f]) => `<option value="${k}" ${formatOf(s) === k ? 'selected' : ''}>${f.label}</option>`).join('')}<option value="custom" ${formatOf(s) === 'custom' ? 'selected' : ''}>Custom (your own team counts)</option><optgroup label="Roadmap templates (fixed stages)">${Object.values(E.TEMPLATES).map(t => `<option value="tpl:${t.key}" ${formatOf(s) === 'tpl:' + t.key ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</optgroup></select>`;
// Matches per group, set by the admin for each stage (S.settings.stageMatches: Stage 1 … Grand Final).
// Older data has one number for every stage (matchesPerStage) and one for the final (finalMatches).
function stageMatches(s = S.settings, n = bracket(s).path.length + 1) {
  const list = Array.isArray(s.stageMatches) ? s.stageMatches.map(Number) : [], ok = v => v >= 1 && v <= 30 ? Math.floor(v) : 0;
  const def = Number(s.matchesPerStage) || E.MATCHES, defFin = Number(s.finalMatches) || E.FINAL_MATCHES;
  const fin = ok(list.length ? list[list.length - 1] : 0) || defFin;   // the last saved number is always the final's
  return Array.from({ length: n }, (_, i) => i === n - 1 ? fin : (i < list.length - 1 && ok(list[i])) || def);
}
// Keep each stage's matches when stages are added, removed or re-spread: the final keeps its number, new stages copy the one before.
function remapMts(mts, newLen) {
  const fin = mts[mts.length - 1], out = [];
  for (let i = 0; i < newLen - 1; i++) out.push(i < mts.length - 1 ? mts[i] : (out[i - 1] ?? mts[0] ?? E.MATCHES));
  out.push(fin);
  return out;
}
// Stage names chosen by the admin (S.settings.stageNames, Stage 1 … Grand Final). '' = the default name.
// Names are cleaned to letters, numbers and simple punctuation, so they are safe wherever they are shown.
function stageNames(s = S.settings, n = bracket(s).path.length + 1) {
  const list = Array.isArray(s.stageNames) ? s.stageNames.map(E.cleanStageName) : [], fin = list.length ? list[list.length - 1] : '';
  return Array.from({ length: n }, (_, i) => i === n - 1 ? fin : i < list.length - 1 ? list[i] : '');
}
function remapNames(names, newLen) {
  const fin = names[names.length - 1] || '', out = [];
  for (let i = 0; i < newLen - 1; i++) out.push(i < names.length - 1 ? names[i] : '');
  out.push(fin);
  return out;
}
const planOpts = () => ({ matches: S.settings.matchesPerStage, finalMatches: S.settings.finalMatches, matchesList: stageMatches(), names: stageNames() });
const pathText = () => tplOn() ? tplDef().label + ': ' + tplRows().map(r => r.entering).join(' → ') : [S.settings.slots, ...bracket().path].join(' → ');
// The whole tournament: stages already generated keep their real teams; the rest follow the admin's team counts.
// Groups never come from how many teams have registered.
function plan() {
  const s = S.settings, b = tplOn() ? null : bracket(), base = tplOn() ? tplRows() : E.planPath(s.slots, Number(s.wildCards) || 0, b.path, b.wcStage, planOpts());
  return base.map((ps, i) => {
    const st = S.stages[i]; if (!st) return ps;
    const out = { ...ps, name: st.name, final: st.final, entering: st.entering, wcJoin: st.wcIn ?? st.wcJoin ?? 0, sizes: units(st).map(g => g.teamIds.length), matches: st.matchCount || ps.matches };
    if (!st.final) {
      if (st.status === 'done') out.advancing = (st.qualified || []).length;
      else { const r = st.kind === 'cs' ? { topN: 1, extra: 0 } : E.qualifyRule(ps.advancing, units(st).length); out.topN = r.topN; out.extra = out.fill = r.extra; }
    }
    return out;
  });
}
// Keep each running stage's qualify numbers in line with the team counts (shown on leaderboards and used by qualifiersOf).
function syncTargets() {
  const p = plan();
  S.stages.forEach(st => { const ps = p[st.index]; if (st.final || st.status === 'done' || !ps || ps.final) return;
    st.toNext = ps.advancing; st.topN = ps.topN; st.extra = ps.extra; });
}
// "Top 6" or "Top 5 + 15 best 6th places"
const qualText = (topN, extra) => `Top ${topN}${extra ? ` + ${extra} best ${ordinal(topN + 1)} place${extra > 1 ? 's' : ''}` : ''}`;
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
// Problems with the bracket, trying settings without saving them (over: slots, wildCards, path, wcStage). Empty = fine.
// Stages already generated are not checked again.
function formatProblems(over = {}) {
  if (tplOn() && !('path' in over)) return E.checkTemplate(tplDef(), over.tplCounts || S.settings.tplCounts, tplLockedKeys(), tplDoneKeys());
  const s = { ...S.settings, ...over }, b = bracket(s);
  const errs = E.checkPath(s.slots, Number(s.wildCards) || 0, b.path, b.wcStage, S.stages.length, stageNames(s));
  return wcJoined() ? errs.filter(e => !e.startsWith('Wild Card teams must be')) : errs;
}
// Stage 1 needs every slot filled with an approved team, so each of the slots ÷ 12 groups is exactly 12. Returns why not, or ''.
function stage1Blocked() {
  const n = approvedSlotCount(), slots = S.settings.slots;
  if (!E.slotsOk(slots)) return `Total slots (${slots}) must be a multiple of 12. Change it in Settings.`;
  if (n < slots) { const down = Math.floor(n / E.GROUP_SIZE) * E.GROUP_SIZE;
    return `All ${slots} slots must be filled with approved teams first (${n} now, ${slots - n} to go).${down >= 24 ? ` Or lower Total slots in Settings to ${down}.` : ''}`; }
  const probs = formatProblems(); if (probs.length) return `The stage team counts need fixing in Settings: ${probs[0]}.`;
  return '';
}
// Groups are shown as numbers (Group 1, 2, 3 …). Older data stores letters (A, B, C …).
const GL = l => /^[A-Z]\d*$/.test(String(l)) ? String(l.charCodeAt(0) - 64 + 26 * (Number(String(l).slice(1)) || 0)) : String(l);
// A group's name: "Group 3"; "Grand Final" when the final is one group; "Final · Group 2" when the admin chose a bigger final.
// short: "Final" / "Final G2" for tight spots.
function gName(st, g, short) {
  if (g.name) return g.name;
  if (!st.final) return 'Group ' + GL(g.label);
  if (st.groups.length <= 1) return short ? 'Final' : st.name;
  return (short ? 'Final G' : st.name + ' · Group ') + (st.groups.indexOf(g) + 1);
}
// Grand Final ranking: one group → its table; several groups → every finalist ranked together on total points.
function finalRows(st) {
  return units(st).length === 1 ? rowsOf(units(st)[0]) : E.standings(st.groups.flatMap(g => g.teamIds), st.groups.flatMap(groupResults));
}
// Real match dates: a stage starts the day after the previous one ends, unless the admin set its own start date.
function stageStart(st) {
  if (st.startDate) return st.startDate;
  if (!S.settings.startDate) return '';
  let d = new Date(S.settings.startDate + 'T00:00:00');
  for (const prev of S.stages) { if (prev.index >= st.index) break;
    if (prev.startDate) d = new Date(prev.startDate + 'T00:00:00');
    const days = Math.max(1, ...prev.groups.flatMap(g => g.matches.map(m => m.day)), prev.groups.length ? 1 + Math.floor((prev.groups.length - 1) / 4) : 1);
    d.setDate(d.getDate() + days); }
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function matchDate(st, m) {
  const s0 = stageStart(st); if (!s0) return 'Day ' + m.day;
  const d = new Date(s0 + 'T00:00:00'); d.setDate(d.getDate() + (m.day - 1));
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
const stageOfMatch = m => S.stages.find(st => st.groups.some(g => g.matches.includes(m)));
const mDate = m => { const st = stageOfMatch(m); return st ? matchDate(st, m) : 'Day ' + m.day; };
// Maps are announced only once a match is live or finished (staff always see them).
const mapShown = m => !!session.role || m.status === 'live' || m.status === 'completed' || m.resultStatus !== 'none';
const mapOf = m => mapShown(m) ? m.map : 'Map TBA';

// Standings of one group. In the Grand Final with Champion Rush on, the rush winner is ranked first.
const RULES_MATCH = ['Check in on My Team before every match', 'Room ID and password appear 15 minutes before the start', 'Join with your slot number. Late teams get 0 points', 'No restart for disconnects', 'Never share room details'];
const RULES_FAIR = ['Only your 4 registered players may play', 'No hacks, panels, emulators or teaming', 'Complaints within 30 minutes, with a screenshot', "The organiser's decision is final"];
// Champion Rush needs one room, so only a 12-team (one-group) Grand Final can use it.
const rushOn = () => tplOn() ? tplRows().slice(-1)[0].mode === 'rush' : S.settings.finalMode === 'rush' && (bracket().path.slice(-1)[0] || E.FINAL_TEAMS) <= E.GROUP_SIZE;
const rushTarget = () => Math.max(1, (tplOn() && tplRows().slice(-1)[0].rushTarget) || Number(S.settings.rushTarget) || 80);
// Champion Rush: a team that has reached the points target is on "match point"; the first such team to win a Booyah is champion.
function rushState(g) {
  const tot = {}, target = rushTarget(); let champion = null, wonIn = null;
  g.teamIds.forEach(id => tot[id] = 0);
  for (const m of g.matches) {
    if (!mDone(m) || !m.results) continue;
    if (!champion) { const w = Object.keys(m.results).find(id => m.results[id].place === 1 && !m.results[id].noShow); if (w && tot[w] >= target) { champion = w; wonIn = m.no; } }
    for (const id of Object.keys(m.results)) { const r = m.results[id]; if (!r.noShow) tot[id] = (tot[id] || 0) + E.matchPoints(r.place, r.kills); }
  }
  return { champion, wonIn, target, matchPoint: g.teamIds.filter(id => tot[id] >= target) };
}
function rowsOf(g) {
  const st = S.stages.find(x => x.groups.includes(g) || (x.pools && x.pools.includes(g)));
  if (st && st.kind === 'cs') return E.csRows(g.teamIds, groupResults(g), st.bestOf);
  if (st && st.pools && st.pools.includes(g)) return E.standings(g.teamIds, lobbiesOf(st, g).flatMap(groupResults));
  const rows = E.standings(g.teamIds, groupResults(g));
  if (!st || !st.final || !rushOn()) return rows;
  const c = rushState(g).champion; if (!c) return rows;
  const i = rows.findIndex(r => r.teamId === c); if (i > 0) rows.unshift(rows.splice(i, 1)[0]);
  rows.forEach((r, k) => r.rank = k + 1);
  return rows;
}
// Tournament logo (uploaded in Settings) or the default badge.
const logoOk = () => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(S.settings.logo || '');
const tlogo = cls => logoOk() ? `<img class="${cls} tl-img" src="${S.settings.logo}" alt="${esc(S.settings.name)} logo">` : `<span class="${cls}">JC</span>`;
function qualifiersOf(stage) {
  // As many teams as the admin's count for the next stage (minus the Wild Cards joining there):
  // all 1st places (best points first), then all 2nd places … then, if the count isn't a whole Top N, the best next-placed teams.
  syncTargets();
  const target = stage.toNext ?? stage.topN * units(stage).length;
  return E.qualifyFromUnits(units(stage).map(u => rowsOf(u)), target);
}

function buildStage(index, teamIds, mode) {
  // Wild Cards join only at the stage the admin chose.
  const wcIds = (wcOn() && !wcJoined() && bracket().wcStage >= 1 && index === bracket().wcStage) ? wcTeams().map(t => t.id) : [];
  const entering = teamIds.length + wcIds.length, ps = plan()[index];
  const final = ps ? ps.final : entering <= E.FINAL_TEAMS;
  const sizes = E.distribute(entering);
  // Leave room for Wild Cards: spread their places over the groups (largest groups first).
  const cap = sizes.slice(); let left = wcIds.length, g = 0;
  while (left > 0) { if (cap[g] > 0) { cap[g]--; left--; } g = (g + 1) % cap.length; }
  const ordered = mode === 'random' ? E.shuffle(teamIds) : teamIds;
  const alloc = mode === 'seeded' ? E.snakeAllocate(ordered, cap) : E.sequentialAllocate(ordered, cap);
  const stage = { index, name: ps ? ps.name : final ? 'Grand Final' : 'Stage ' + (index + 1), final, status: 'draft', entering, wcJoin: wcIds.length,
    topN: final || !ps ? null : E.qualifyRule(ps.advancing, sizes.length).topN, extra: final || !ps ? 0 : E.qualifyRule(ps.advancing, sizes.length).extra, toNext: final || !ps ? null : ps.advancing,
    matchCount: ps ? ps.matches : stageMatches()[index] || (final ? E.FINAL_MATCHES : E.MATCHES), wcTray: wcIds, sizes, groups: [] };
  stage.groups = alloc.map((ids, gi) => ({ label: final && alloc.length === 1 ? 'Final' : String.fromCharCode(65 + (gi % 26)) + (gi >= 26 ? Math.floor(gi / 26) : ''), teamIds: ids, matches: [] }));
  return stage;
}
function makeMatches(stage) {
  const cs = stage.kind === 'cs', n = cs ? stage.bestOf || 1 : stage.matchCount || (stage.final ? E.FINAL_MATCHES : E.MATCHES), half = Math.ceil(n / 2);
  stage.groups.forEach((g, gi) => {
    g.matches = Array.from({ length: n }, (_, i) => {
      // Paired lobbies share teams, so each plays on its own day; a ClashSquad pair plays its games 30 minutes apart.
      const day = stage.pools ? 1 + gi : cs ? 1 : stage.final ? (i < half ? 1 : 2) : 1 + Math.floor(gi / 4);
      const k = cs ? i : stage.final ? i % half : i;
      const mins = 18 * 60 + k * (cs ? 30 : 40);
      return { id: 'm' + stage.index + '-' + gi + '-' + i, no: i + 1, map: MAPS[i % MAPS.length], day, time: `${(Math.floor(mins / 60) - 12)}:${String(mins % 60).padStart(2, '0')} PM`,
        status: 'scheduled', roomId: '', roomPass: '', checkins: [], results: null, resultStatus: 'none', screenshots: [] };
    });
  });
}
// Demo tournament (Settings → Demo data): sample teams, Stages 1 and 2 played and closed, Stage 3 published with half of
// each group's matches played and one match live. Same steps as the Stages buttons: generate, publish, simulate, approve.
function loadDemoTournament() {
  const ids = slotTeams().filter(t => t.status === 'approved').sort((a, b) => a.slotNo - b.slotNo).map(t => t.id);
  S.stages.push(buildStage(0, ids, 'sequential')); S.settings.regOpen = false;
  for (let k = 0; k < 20; k++) {
    const st = S.stages[k];
    st.wcTray.slice().forEach(id => { const g = st.groups.reduce((a, b) => b.teamIds.length < a.teamIds.length ? b : a); if (g.teamIds.length < E.GROUP_SIZE) { g.teamIds.push(id); st.wcTray = st.wcTray.filter(x => x !== id); } });
    makeMatches(st); st.status = 'published';
    const last = k === 2 || st.final;
    st.groups.forEach(g => { const upto = last ? Math.floor(g.matches.length / 2) : g.matches.length;
      g.matches.forEach((m, i) => { if (i < upto) Object.assign(m, { checkins: g.teamIds.slice(), results: randomResults(g.teamIds), status: 'completed', screenshots: ['simulated.png'], resultStatus: 'approved' }); }); });
    if (last) { const m = st.groups[0].matches.find(x => !mDone(x)); if (m) m.status = 'live'; break; }
    st.qualified = qualifiersOf(st); st.status = 'done';
    S.stages.push(buildStage(k + 1, st.qualified, 'seeded'));
  }
}
// ---------- template stages ----------
// Can this template stage be generated now? Stages are created in template order; a stage needs its feeding stages finished.
function tplBlocked(ps) {
  if (S.stages.length !== ps.index) return S.stages.length > ps.index ? 'already generated' : 'generate the stages before it first';
  const waiting = ps.from.map(stageByKey).find(st => !st || st.status !== 'done');
  if (ps.from.length && waiting !== undefined) { const k = ps.from.find(k => { const st = stageByKey(k); return !st || st.status !== 'done'; });
    return `finish ${tplDef().stages.find(d => d.key === k).name} first (approve its qualifiers)`; }
  const probs = formatProblems(); if (probs.length) return 'the team numbers need fixing in Settings: ' + probs[0];
  if (ps.entry === 'slots') { const n = approvedSlotCount(); if (n < ps.entering) return `${ps.entering} approved registered teams are needed (${n} now)`; }
  const wcNeed = ps.entry === 'wc' ? ps.entering : ps.wcJoin, wcHave = unplacedWc().length;
  if (wcNeed > wcHave) return `${wcNeed} approved Wild Card teams are needed for this stage (${wcHave} available). Add them on the Wild Cards page`;
  return '';
}
// Build a template stage: registered teams (entry stage), Wild Card teams (Wild Card entry stage) or the qualifiers of
// the stages feeding it, plus the Wild Cards joining here (they wait in the tray until placed).
function buildTplStage(ps, mode) {
  let ids, wcIds = [];
  if (ps.entry === 'slots') ids = slotTeams().filter(t => t.status === 'approved').sort((a, b) => a.slotNo - b.slotNo).map(t => t.id).slice(0, ps.entering);
  else if (ps.entry === 'wc') ids = unplacedWc().slice(0, ps.entering).map(t => t.id);
  else {
    // Qualifiers from several stages: take them in turn (1st of each list, then 2nd …) so the seeding stays fair.
    const lists = ps.from.map(k => (stageByKey(k).qualified || []).slice()); ids = [];
    while (lists.some(l => l.length)) lists.forEach(l => { if (l.length) ids.push(l.shift()); });
    wcIds = unplacedWc().slice(0, ps.wcJoin).map(t => t.id);
  }
  const n = ps.units, size = ps.unitSize, cap = Array(n).fill(size);
  let left = wcIds.length, g = 0; while (left > 0) { if (cap[g] > 0) { cap[g]--; left--; } g = (g + 1) % n; }
  let alloc = null;
  if (ps.seed === 'pairs') { const src = stageByKey(ps.from[0]), a = E.pairsAllocate(src.qualifiedBy || [], ps.pairs || []);
    if (a.length === n && a.every((x, i) => x.length <= cap[i]) && a.flat().length === ids.length) alloc = a; }
  if (!alloc) {
  if (ps.seed === 'tiers') alloc = E.sequentialAllocate(ids, cap);
  else alloc = mode === 'random' ? E.sequentialAllocate(E.shuffle(ids), cap) : mode === 'sequential' || ps.kind === 'cs' ? E.sequentialAllocate(ids, cap) : E.snakeAllocate(ids, cap);
  }
  // Template group names (A, B, C · Phase 1 · T1 · A vs B); more groups than the template names continue the pattern.
  const tplLabel = gi => { const L = ps.labels; if (!L) return null; if (L[gi]) return L[gi];
    const f = L[0]; return /^[A-Z]$/.test(f) ? String.fromCharCode(65 + gi) : /^(.*?)(\d+)$/.test(f) ? f.replace(/\d+$/, String(gi + 1)) : 'Group ' + (gi + 1); };
  const label = gi => ps.kind === 'cs' ? (ps.final ? 'Final' : 'Pair ' + (gi + 1)) : ps.labels ? tplLabel(gi) : n === 1 ? (ps.final ? 'Final' : '1') : String(gi + 1);
  const name = gi => { if (ps.kind === 'cs') return ps.final ? ps.name : 'Pair ' + (gi + 1); if (!ps.labels) return n === 1 ? ps.name : 'Group ' + (gi + 1);
    const l = tplLabel(gi); return /^[A-Z]$/.test(l) ? 'Group ' + l : l.replace(/^T(\d+)$/, 'Tier $1'); };
  const list = alloc.map((teamIds, gi) => ({ label: label(gi), name: name(gi), teamIds, matches: [] }));
  const stage = { index: ps.index, tpl: ps.key, path: ps.path, kind: ps.kind, name: ps.name, final: ps.final, status: 'draft', entering: ps.entering, wcJoin: 0, wcIn: wcIds.length + (ps.entry === 'wc' ? ids.length : 0),
    topN: ps.topN, extra: ps.extra, toNext: ps.advancing, matchCount: ps.matches, bestOf: ps.bestOf, unitSize: size, wcTray: wcIds, sizes: cap, groups: [] };
  if (ps.kind === 'paired') stage.pools = list; else stage.groups = list;
  return stage;
}
// Wild Cards in the tray go to the emptiest group (or ClashSquad pair) of the stage.
function autoPlaceWc(st) {
  st.wcTray.slice().forEach(id => { const g = units(st).reduce((a, b) => b.teamIds.length < a.teamIds.length ? b : a); if (g.teamIds.length < unitSize(st)) { g.teamIds.push(id); st.wcTray = st.wcTray.filter(x => x !== id); log('Wild Card placed', team(id).name + ' → ' + gName(st, g)); } });
}
// Publish a stage: every group full, then the matches. Returns a problem, or ''.
function publishStage(st) {
  const size = unitSize(st), off = units(st).find(g => g.teamIds.length !== size);
  if (off) return `Every group needs exactly ${size} teams: ${gName(st, off)} has ${off.teamIds.length}`;
  if (st.pools) st.groups = E.pairLobbies(st.pools.length).map(([a, b]) => ({ label: st.pools[a].label + st.pools[b].label, name: (st.pools[a].name || '') .replace(/^Group /, '') + ' vs ' + (st.pools[b].name || '').replace(/^Group /, ''), pools: [a, b], teamIds: [...st.pools[a].teamIds, ...st.pools[b].teamIds], matches: [] }));
  makeMatches(st); st.status = 'published';
  units(st).forEach(u => u.teamIds.forEach((id, i) => { const g = st.groups.find(x => x.teamIds.includes(id)), m = g.matches[0];
    notifyT(id, st.index, 'stage_group', [team(id)?.name, gName(st, u), S.settings.name + ' ' + st.name, g.teamIds.indexOf(id) + 1, matchDate(st, m), m.time]); }));
  log(st.name + ' published', units(st).length + (st.kind === 'cs' ? ' pairs' : ' groups')); return '';
}
// ClashSquad: a random game (one team to 4 rounds) and, once a pair is decided, its remaining games are not played.
function randomCs(teamIds) { const w = Math.random() < .5 ? 0 : 1, res = {}; teamIds.forEach((id, i) => { res[id] = { rounds: i === w ? E.CS_ROUNDS : Math.floor(Math.random() * E.CS_ROUNDS), kills: Math.floor(Math.random() * 12) }; }); return res; }
function csSettle(st, g) {
  if (st.kind !== 'cs') return;
  // A corrected game can change who leads: bring back skipped games, then skip again only what is still not needed.
  g.matches.forEach(m => { if (m.resultStatus === 'skipped') Object.assign(m, { status: 'scheduled', resultStatus: 'none' }); });
  if (!E.csTie(g.teamIds, groupResults(g), st.bestOf).decided) return;
  g.matches.forEach(m => { if (!mDone(m)) Object.assign(m, { status: 'skipped', resultStatus: 'skipped', results: null, roomId: '', roomPass: '' }); });
}
// Simulate results (all, or the first half of each group's matches for a demo).
function simulateStage(st, half) {
  st.groups.forEach(g => { const upto = half ? Math.floor(g.matches.length / 2) : g.matches.length;
    g.matches.forEach((m, i) => { if (i < upto && !mDone(m)) Object.assign(m, { checkins: g.teamIds.slice(), results: st.kind === 'cs' ? randomCs(g.teamIds) : randomResults(g.teamIds), status: 'completed', screenshots: ['simulated.png'], resultStatus: 'approved' }); csSettle(st, g); }); });
}
// Approve the qualifiers (or finish the tournament) and tell every team.
function qualifyStage(st) {
  st.qualified = st.final ? [] : qualifiersOf(st); st.status = 'done';
  st.qualifiedBy = units(st).map(u => st.qualified.filter(id => u.teamIds.includes(id)));
  const pts = r => st.kind === 'cs' ? '-' : r.points;
  if (st.final) finalRows(st).forEach(r => notifyT(r.teamId, st.index, 'stage_standings', [team(r.teamId)?.name, S.settings.name + ' ' + st.name, r.rank, st.name, pts(r), r.rank === 1 ? 'Champions' : 'Tournament complete']));
  else units(st).forEach(u => rowsOf(u).forEach(r => st.qualified.includes(r.teamId)
    ? notifyT(r.teamId, st.index, 'stage_standings', [team(r.teamId)?.name, st.name, r.rank, gName(st, u), pts(r), 'Qualified for the next stage'])
    : notifyT(r.teamId, st.index, 'team_eliminated', [team(r.teamId)?.name, S.settings.name, r.rank, st.name + ' · ' + gName(st, u), pts(r)])));
  log(st.final ? 'Tournament finished' : st.name + ' qualifiers approved', st.final ? '' : st.qualified.length + ' teams');
}
// Demo for a template: sample teams for its numbers, then each stage generated, played and closed up to a live stage.
const TPL_LIVE = { rbz: 's4', winter: 'wz', tvk: 'qf' };
function loadDemoTemplate(key) {
  const keep = S.settings, tpl = E.TEMPLATES[key], rows = E.tplPlan(tpl, {}), wc = rows.reduce((a, r) => a + (r.wcJoin || 0), 0);
  loadSample(rows.find(r => r.entry === 'slots').entering, wc);
  if (Cloud.on) S.settings = keep;
  Object.assign(S.settings, { template: key, tplCounts: {}, slots: rows.find(r => r.entry === 'slots').entering, wildCards: wc, finalMode: rows.slice(-1)[0].mode === 'rush' ? 'rush' : 'normal', rushTarget: rows.slice(-1)[0].rushTarget || S.settings.rushTarget, regOpen: false });
  for (const ps of tplRows()) {
    const why = tplBlocked(ps); if (why) { toast(ps.name + ': ' + why); break; }
    const st = buildTplStage(ps, 'sequential'); S.stages.push(st); autoPlaceWc(st);
    const err = publishStage(st); if (err) { toast(err); break; }
    const live = ps.key === TPL_LIVE[key];
    simulateStage(st, live);
    if (live) { const m = st.groups[0].matches.find(x => !mDone(x)); if (m) m.status = 'live'; break; }
    qualifyStage(st);
  }
  log('Demo tournament loaded', tpl.label);
}
function findTeamPlace(teamId) {
  for (let si = S.stages.length - 1; si >= 0; si--) {
    const st = S.stages[si];
    const gi = st.groups.findIndex(g => g.teamIds.includes(teamId));
    if (gi < 0 && st.pools) { const u = st.pools.find(p => p.teamIds.includes(teamId)); if (u) return { stage: st, group: u, slot: u.teamIds.indexOf(teamId) + 1, unit: u }; }
    if (gi >= 0) return { stage: st, group: st.groups[gi], slot: st.groups[gi].teamIds.indexOf(teamId) + 1, unit: units(st).find(u => u.teamIds.includes(teamId)) || st.groups[gi] };
  }
  return null;
}
function allApproved(stage) { return stage.groups.every(g => g.matches.every(mDone)); }

// ---------- sample data ----------
// Sample In Game Names: gamer-tag style, unique, at most 12 characters.
const TAG = ['Ravi', 'Arun', 'Karthi', 'Vijay', 'Surya', 'Ajith', 'Dinesh', 'Hari', 'Praveen', 'Siva', 'Ganesh', 'Naveen', 'Kumar', 'Bala', 'Mani', 'Prakash', 'Sathish', 'Vimal', 'Rahul', 'Deepak', 'Priya', 'Divya', 'Kavya', 'Anu', 'Meena', 'Rohit', 'Imran', 'Joseph', 'Arjun', 'Vikram'];
const TAG_STYLE = [n => n + 'FF', n => 'xX' + n, n => n + 'Op', n => 'Pro' + n, n => n + 'YT', n => 'Its' + n, n => n + 'Gg', n => 'Mr' + n];
const ADJ = ['Thunder', 'Blaze', 'Cobra', 'Storm', 'Ghost', 'Rider', 'Titan', 'Wolf', 'Venom', 'Hawk', 'Viper', 'Joker', 'Shadow', 'Phoenix', 'Raptor', 'Falcon', 'Rogue', 'Inferno', 'Fury', 'Spartan', 'Kraken', 'Nova', 'Reaper', 'Panther', 'Sniper', 'Dragon', 'Bullet', 'Ninja', 'Legend', 'Alpha'];
const NOUN = ['Squad', 'Army', 'Gaming', 'Esports', 'Clan', 'Force', 'Kings', 'Gang', 'Boys', 'Unit', 'Crew', 'X'];
function loadSample(slots = 252, wcCount = 12) {
  S = fresh(); S.settings = Object.assign({}, S.settings);
  let mob = 9000000000, uid = 612340000, k = 0;  // dummy UIDs start at 6123…, away from Team Thunder's 5123… UIDs
  const mk = (name, entry) => {
    const players = [0, 1, 2, 3].map(() => {
      const n = TAG[k % TAG.length], style = TAG_STYLE[Math.floor(k / TAG.length) % TAG_STYLE.length], round = Math.floor(k / (TAG.length * TAG_STYLE.length));
      const ign = (style(n) + (round ? round : '')).slice(0, 12); k++; mob += 7; uid += 13;
      return { name: ign, mobile: String(mob), email: n.toLowerCase() + (mob % 10000) + '@mail.in', uid: String(uid) };
    });
    const t = makeTeam({ name, players }, entry, 'sample'); t.status = 'approved'; return t;
  };
  const thunder = mk('Team Thunder', 'SLOT');
  thunder.players = [
    { name: 'THxRavi', mobile: '9876543210', email: 'ravi@mail.in', uid: '512345678' },
    { name: 'THxArun', mobile: '9876543211', email: 'arun@mail.in', uid: '512345679' },
    { name: 'THxKarthik', mobile: '9876543212', email: 'karthik@mail.in', uid: '512345680' },
    { name: 'THxVijay', mobile: '9876543213', email: 'vijay@mail.in', uid: '512345681' }];
  thunder.captainMobile = '9876543210';
  for (let i = 1; i < slots; i++) mk(ADJ[i % ADJ.length] + ' ' + NOUN[Math.floor(i / ADJ.length) % NOUN.length] + (i >= ADJ.length * NOUN.length ? ' ' + i : ''), 'SLOT');
  const WCN = ['Creator Kings', 'Stream Legends', 'YT Warriors', 'Live Snipers', 'Insta Rush', 'Shorts Squad', 'Clip Kings', 'Reel Raiders', 'Vlog Vipers', 'Meme Mafia', 'Duo Gamers', 'Fan Army'];
  for (let i = 0; i < wcCount; i++) mk(WCN[i % WCN.length] + (i >= WCN.length ? ' ' + (Math.floor(i / WCN.length) + 1) : ''), 'WC');
  log('Sample data loaded', slots + ' slot teams + ' + wcCount + ' Wild Cards');
  save();
}

// ---------- registration form ----------
// opt.sub: an optional extra player (substitute / new player). Only the captain's email is required.
function playerFields(prefix, i, p = {}, opt = {}) {
  const sub = !!opt.sub, mailReq = opt.emailRequired ?? (!sub && i === 0), star = sub ? '' : ' *';
  const title = opt.title || (sub ? 'Substitute <span class="muted">(optional)</span>' : `Player ${i + 1}${i === 0 ? ' · Captain (contact)' : ''}`);
  return `<div class="player${sub ? ' player-sub' : ''}"><h4>${title}</h4>${opt.note ? `<p class="small muted" style="margin:-4px 0 8px">${opt.note}</p>` : ''}<div class="pf">
    <div><label>In Game Name${star}</label><input name="${prefix}${i}name" value="${esc(p.name)}" ${sub ? '' : 'required'} maxlength="20" autocomplete="off" placeholder="As shown in Free Fire"></div>
    <div><label>Mobile${star}</label><input name="${prefix}${i}mobile" value="${esc(p.mobile)}" inputmode="numeric" maxlength="10" ${sub ? '' : 'required'} placeholder="10 digits"></div>
    <div><label>Email${mailReq ? ' *' : ' <span class="muted">(optional)</span>'}</label><input name="${prefix}${i}email" value="${esc(p.email)}" type="email" ${mailReq ? 'required' : ''}></div>
    <div><label>Free Fire UID${star}</label><input name="${prefix}${i}uid" value="${esc(p.uid)}" inputmode="numeric" maxlength="12" ${sub ? '' : 'required'} placeholder="8–12 digits"></div>
  </div></div>`;
}
const subFields = d => playerFields('s', 0, (d.subs || [])[0] || {}, { sub: true, note: 'A 5th player who can come in for anyone. Fill In Game Name, mobile and UID, or leave it all empty.' });
const readPlayer = (f, key) => ({ name: (f.get(key + 'name') || '').trim(), mobile: (f.get(key + 'mobile') || '').replace(/\D/g, ''),
  email: (f.get(key + 'email') || '').trim().toLowerCase(), uid: (f.get(key + 'uid') || '').replace(/\D/g, '') });
function readTeamForm(form) {
  const f = new FormData(form);
  return { name: (f.get('teamName') || '').trim(), players: [0, 1, 2, 3].map(i => readPlayer(f, 'p' + i)),
    subs: f.has('s0name') ? [readPlayer(f, 's0')].filter(p => !E.isBlankPlayer(p)) : undefined, waOptIn: !!f.get('waOptIn') };
}
// Registration: the captain agrees to get the Team ID and match updates on WhatsApp (Meta needs this opt-in).
const waOptInField = d => `<label style="display:flex;gap:8px;align-items:flex-start;font-weight:500;color:var(--ink)"><input type="checkbox" name="waOptIn" ${d.waOptIn ? 'checked' : ''}> Send our Team ID and match updates to the captain's WhatsApp (from ${esc(S.settings.organiser || 'the organiser')}). Optional: you can still see everything on My Team.</label>`;
let formDraft = null, formErrors = [], formLogo = null, wcLogo = null;
function logoField(cur) {
  return `<label>Team logo * <span class="muted">(PNG or JPG, square works best)</span></label>
  <div class="row"><span class="logo-prev">${cur ? `<img src="${cur}" alt="Team logo preview">` : 'No logo'}</span><input type="file" name="logo" accept="image/png,image/jpeg,image/webp" data-act="logo" style="flex:1;min-width:200px"></div>`;
}
// Shrink the uploaded logo to 128px so it fits in browser storage.
// Complaint screenshots: shrink to at most 1280px wide (JPEG) so they can be stored and shown to the admin.
function readShot(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.size) return resolve(null);
    if (!file.type.startsWith('image/')) return reject(new Error('The screenshot must be an image'));
    if (file.size > 15 * 1024 * 1024) return reject(new Error('Screenshot must be under 15 MB'));
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = Math.min(1280, img.width), h = Math.round(img.height * w / img.width), q = 0.72, out;
      for (let i = 0; i < 4; i++) {
        const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
        out = c.toDataURL('image/jpeg', q);
        if (out.length <= 600000) break;
        w = Math.round(w * 0.75); h = Math.round(h * 0.75); q -= 0.08;
      }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}
// Change one team's position/kills in a match. If another team already has that position, the two swap.
function changeResult(m, g, teamId, place, kills, noShow) {
  const r = m.results[teamId] || {}, before = { ...r };
  if (!noShow && place && r.place !== place) {
    const other = Object.keys(m.results).find(id => id !== teamId && m.results[id].place === place && !m.results[id].noShow);
    if (other) m.results[other].place = r.noShow ? null : r.place;
    if (other && !m.results[other].place) { const used = new Set(Object.values(m.results).filter(x => !x.noShow).map(x => x.place)); for (let p = 1; p <= g.teamIds.length; p++) if (!used.has(p) && p !== place) { m.results[other].place = p; break; } }
  }
  m.results[teamId] = noShow ? { noShow: true, place: null, kills: 0 } : { place, kills: Math.max(0, kills | 0) };
  return { before, after: m.results[teamId] };
}
const resultText = r => !r || r.noShow ? 'no-show' : '#' + r.place + ', ' + r.kills + ' kills (' + E.matchPoints(r.place, r.kills) + ' pts)';
function resultEditor(m, g, teamId, attrs) {
  const r = m.results?.[teamId] || {};
  return `<form data-form="fixresult" ${attrs} class="fixer">
    <div class="small muted">Now: <b>${resultText(r)}</b></div>
    <div class="row" style="margin-top:6px"><label class="inl">Position<select name="place">${g.teamIds.map((_, k) => `<option ${r.place === k + 1 ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></label>
      <label class="inl">Kills<input name="kills" type="number" min="0" max="99" value="${r.noShow ? 0 : (r.kills ?? 0)}"></label>
      <label class="inl chk"><input type="checkbox" name="ns" ${r.noShow ? 'checked' : ''}> No-show</label>
      <button class="btn small">Save</button></div>
    <div class="small muted" style="margin-top:4px">If another team already has that position, the two swap automatically.</div></form>`;
}
let openFix = null;
function readLogo(file, cb) {
  if (!file || !file.type.startsWith('image/')) { toast('Please choose an image'); return; }
  if (file.size > 3 * 1024 * 1024) { toast('Logo must be under 3 MB'); return; }
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 128, 128);
    URL.revokeObjectURL(url); cb(c.toDataURL('image/jpeg', .85));
  };
  img.onerror = () => toast('Could not read that image');
  img.src = url;
}
function viewRegister() {
  const used = usedSlots(), total = S.settings.slots, left = Math.max(0, total - used);
  const closed = !S.settings.regOpen || S.stages.length > 0;
  const d = formDraft || { name: '', players: [{}, {}, {}, {}] };
  return `<div class="reg">
  <div class="card glass">
    <div class="eyebrow">Squad registration</div><h2 style="margin:4px 0 14px">Enter your team</h2>
    <div class="slots"><span><b style="color:var(--ink)">${left}</b> of ${total} slots left</span><div class="bar"><i style="width:${total ? Math.min(100, used / total * 100) : 0}%"></i></div></div>
    ${closed ? `<div class="notice" style="margin-top:12px">Registration is closed.</div>` : `
    ${left === 0 ? `<div class="notice" style="margin-top:12px">All slots are full. You can still register and join the <b>waitlist</b>; you get a slot if a team drops out.</div>` : ''}
    ${formErrors.length ? `<div class="errors"><b>Please fix:</b><ul>${formErrors.map(e => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
    <p class="small muted" style="margin:10px 0 0">Already registered? <a href="#/my-team">Log in to My Team</a></p>
    <form data-form="register" novalidate>
      <label>Team name *</label><input name="teamName" value="${esc(d.name)}" required maxlength="30">
      ${logoField(formLogo)}
      ${d.players.map((p, i) => playerFields('p', i, p)).join('')}
      ${subFields(d)}
      ${waOptInField(d)}
      <label style="display:flex;gap:8px;align-items:flex-start;font-weight:500;color:var(--ink)"><input type="checkbox" name="agree" required> I accept the <a href="#/info">rules</a> and confirm all players are 18+ or have a parent's permission.</label>
      <div class="row" style="margin-top:14px"><button class="btn btn-lg" type="submit">Submit registration</button></div>
    </form>`}
  </div>
  <aside class="reg-side">
    <div class="card glass prize-card"><div class="eyebrow">Prize pool</div><div class="prize">${esc(S.settings.prize || 'Free entry')}</div><div class="muted small">Free entry · Squad of 4</div></div>
    ${countdownCard()}
    <div class="card glass"><div class="eyebrow">How it works</div>
      <ol class="steps">
        <li><b>Register</b><span>Fill in your team, logo and 4 players.</span></li>
        <li><b>Get approved</b><span>Save your Team ID. We check every entry.</span></li>
        <li><b>Check in & play</b><span>Room ID appears on My Team before each match.</span></li>
      </ol>
    </div>
    <div class="small muted" style="text-align:center">Registration closes ${fmtDate(S.settings.regCloses)}</div>
  </aside></div>`;
}
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
function countdownCard() {
  const t = S.settings.startDate ? new Date(S.settings.startDate + 'T18:00:00+05:30') - Date.now() : 0;
  if (t <= 0) return '';
  const d = Math.floor(t / 864e5), h = Math.floor(t / 36e5) % 24, m = Math.floor(t / 6e4) % 60;
  return `<div class="card glass"><div class="eyebrow">Tournament starts in</div><div class="cd" data-cd="${S.settings.startDate}"><div><b>${d}</b><span>Days</span></div><div><b>${h}</b><span>Hours</span></div><div><b>${m}</b><span>Mins</span></div></div><div class="small muted">${fmtDate(S.settings.startDate)} · 6:00 PM IST</div></div>`;
}
function submitRegister(form) {
  const data = readTeamForm(form);
  formDraft = data;
  const errors = E.validateTeam(data, allPlayers(), S.teams.filter(t => t.status !== 'rejected').map(t => t.name));
  if (!formLogo) errors.push('Team logo is required');
  if (!new FormData(form).get('agree')) errors.push('Please accept the rules');
  data.logo = formLogo;
  formErrors = errors;
  if (errors.length) { render(); window.scrollTo(0, 0); return; }
  if (Cloud.on) {
    const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Submitting…';
    Cloud.register(data).then(r => {
      lastRegistered = { ...r, players: [] }; S.teams.push(lastRegistered); session.myTeam = r.code;
      formDraft = null; formErrors = []; formLogo = null; save();
      location.hash = '#/registered/' + r.code;
    }, err => { formErrors = [err.message]; render(); window.scrollTo(0, 0); });
    return;
  }
  const t = makeTeam(data, 'SLOT', 'form');
  demoSetPass(t, genPass(), 'email'); session.myTeam = t.code;
  log('Team registered', t.code + ' ' + t.name);
  formDraft = null; formErrors = []; formLogo = null; save();
  location.hash = '#/registered/' + t.code;
}
let lastRegistered = null;
function viewRegistered(code) {
  const t = S.teams.find(x => x.code === code) || (lastRegistered && lastRegistered.code === code ? lastRegistered : null);
  if (!t) return `<p>Team not found.</p>`;
  const msg = `${t.name} is registered for ${S.settings.name}. Team ID: ${t.code}.`;
  const wcNote = t.entry === 'WC' ? '<div class="notice" style="text-align:left;margin-bottom:10px">★ <b>Wild Card entry received.</b> The organiser will approve it and place your team in its stage. Until then, your team is not shown on the public site.</div>' : '';
  // Where the Team ID and temporary password went. Online: what the database really sent. Offline demo: shown here.
  const where = 'your email' + ((Cloud.on ? t.whatsapped : t.waOptIn) ? ' and WhatsApp' : '');
  const sent = Cloud.on
    ? (t.emailed ? `📧 Your Team ID and a <b>temporary password</b> were sent to ${where}${t.emailTo ? ' (' + esc(t.emailTo) + ')' : ''}. Check spam if you don't see the email in a few minutes.`
      : '📧 Your temporary password will be emailed to the captain soon.')
    : `📧 On the live site your Team ID and a <b>temporary password</b> are sent to ${where}. <span class="muted">Demo:</span> your temporary password is <code class="pw">${esc(t.pass || '')}</code>`;
  const state = t.entry === 'WC' ? '<span class="badge b-wc">Wild Card</span> ' + statusBadge(t.status) : t.status === 'waitlist' ? '<span class="badge b-warn">Waitlist</span> All slots are full right now.' : 'Slot ' + t.slotNo + ' · ' + statusBadge(t.status);
  return `<div class="card ok reg-done" style="max-width:560px;margin:auto;text-align:center">
    <div class="rd-badge" aria-hidden="true"><svg viewBox="0 0 96 96"><path class="rd-hex" d="M48 5 85 26.5v43L48 91 11 69.5v-43z"/><path class="rd-hex2" d="M48 15 76 31v34L48 81 20 65V31z"/><path class="rd-chk" d="M33 49.5 43.5 60 64 38"/></svg></div>
    <div class="rd-eb">${t.status === 'waitlist' ? 'On the waitlist' : 'Slot locked in'}</div>
    <h1>Your team is in review</h1>
    ${wcNote}
    <div class="rd-id">${avatar(t, 64)}<div class="rd-id-t"><span>Team ID</span><div class="big-code">${esc(t.code)}</div></div>
      <button class="btn small ghost" data-act="copy" data-text="${esc(t.code)}">Copy ID</button></div>
    <p>${esc(t.name)} · ${state}</p>
    <div class="notice" style="text-align:left">${sent}<br>Log in on <b>My Team</b> with your captain email or Team ID and this password, then set your own password.</div>
    <div class="notice small" style="text-align:left;margin-top:8px">✏️ You can change your team members on My Team only <b>until the admin approves your team</b>. After approval, ask the organiser for a substitute instead.</div>
    <div class="row" style="justify-content:center;margin-top:12px">
      <a class="btn" href="#/my-team">Open My Team</a>
      <a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Share on WhatsApp</a>
    </div></div>`;
}

// ---------- team dashboard ----------
let loginError = '';
let resetMsg = '';
function viewMyTeamLogin() {
  return `<div class="card glass" style="max-width:420px;margin:auto">
    <h1>My Team</h1><p class="sub">Log in with the captain's email or your Team ID, and your password.</p>
    ${loginError ? `<div class="errors">${esc(loginError)}</div>` : ''}
    <form data-form="teamlogin">
      <label>Captain email or Team ID</label><input name="email" type="text" required autocomplete="username" placeholder="captain@email.com or FF-0001">
      <label>Password</label><input name="password" type="password" required autocomplete="current-password">
      <div class="row" style="margin-top:14px"><button class="btn">Log in</button></div>
    </form>
    ${Cloud.on ? `<details style="margin-top:16px"${resetMsg ? ' open' : ''}><summary class="small">Forgot or didn't get the password?</summary>
      <form data-form="forgot" style="margin-top:8px"><label>Captain email</label><input name="email" type="email" required>
        <div class="row" style="margin-top:10px"><button class="btn ghost small">Email me a new password</button></div></form>
      ${resetMsg ? `<p class="small" style="margin-top:8px">${esc(resetMsg)}</p>` : ''}
    </details>` : `<p class="small muted" style="margin-top:14px">Demo: Team Thunder → <b>FF-0001</b> with password <b>9876543210</b> (sample teams use the captain's mobile as their first password). A team you register here shows its password on the success screen.</p>`}
  </div>`;
}
function nextAction(t) {
  if (t.status === 'pending') return { label: 'Status', main: 'Waiting for admin approval', sub: t.entry === 'WC' ? 'Your Wild Card entry has been received.' : 'Slot ' + t.slotNo + ' is reserved for you.' };
  if (t.status === 'waitlist') return { label: 'Status', main: 'On the waitlist', sub: 'You get a slot if a registered team drops out.' };
  if (t.status === 'rejected') return { label: 'Status', main: 'Registration rejected', sub: t.reason || '' };
  const place = findTeamPlace(t.id);
  if (!place) {
    if (t.entry === 'WC') { const p = plan(), j = p.find(s => s.wcJoin); return { label: 'Wild Card', main: 'You enter at ' + (j ? j.name : 'a later stage'), sub: 'The admin will place you in a group and slot.' }; }
    return { label: 'Approved ✅', main: 'Groups are being prepared', sub: 'You will see your group and slot here.' };
  }
  const { stage, group, slot, unit } = place;
  if (stage.status === 'draft') return { label: stage.name, main: 'Groups are being prepared', sub: '' };
  if (stage.status === 'done') {
    if (stage.final) { const r = rowsOf(unit).find(x => x.teamId === t.id); return { label: stage.name + ' finished', main: r.rank === 1 ? '🏆 Champions!' : 'Final rank: #' + r.rank, sub: r.points + ' points' }; }
    if ((stage.qualified || []).includes(t.id)) return { label: stage.name + ' finished', main: 'Qualified ✅', sub: 'Next stage groups are being prepared.' };
    const r = rowsOf(unit).find(x => x.teamId === t.id);
    return { label: stage.name + ' finished', main: 'Eliminated', sub: 'Rank #' + r.rank + ' in ' + gName(stage, unit) + (stage.kind === 'cs' ? '' : ' · ' + r.points + ' points') };
  }
  // Next match across every lobby the team plays in (a paired group plays in two lobbies).
  const mine = stage.groups.filter(x => x.teamIds.includes(t.id)).flatMap(x => x.matches.map(mm => ({ mm, x }))).sort((a, b) => a.mm.day - b.mm.day || a.mm.time.localeCompare(b.mm.time));
  const nx = mine.find(o => !mDone(o.mm)), m = nx && nx.mm, lob = nx ? nx.x : group;
  const where = `${stage.name} · ${gName(stage, unit)}${lob !== unit ? ' · ' + gName(stage, lob) : ''} · Slot ${lob.teamIds.indexOf(t.id) + 1}`;
  if (!m) return { label: where, main: 'All matches played', sub: 'Waiting for qualifiers to be approved.' };
  const head = `Match ${m.no} · ${mapOf(m)} · ${matchDate(stage, m)}, ${m.time}`;
  const checked = m.checkins.includes(t.id);
  if (m.status === 'scheduled') return { label: where, main: head, sub: 'Check-in opens 30 minutes before the match.' };
  if (!checked && (m.status === 'checkin' || m.status === 'room')) return { label: where, main: head, sub: 'Check in now to see the room details.', action: `<button class="btn" data-act="checkin" data-m="${m.id}" data-t="${t.id}">Check in</button>` };
  if (!checked) return { label: where, main: head, sub: 'You did not check in for this match.' };
  if (m.status === 'checkin') return { label: where, main: head, sub: 'Checked in ✅ Room ID and password will appear here 15 minutes before the start.' };
  if (m.status === 'room') return { label: where, main: head, sub: 'Join the custom room in Free Fire with your slot number ' + (lob.teamIds.indexOf(t.id) + 1) + '.',
    room: `<div class="room"><div><span>Room ID</span><b>${esc(m.roomId)}</b><button class="btn small ghost" data-act="copy" data-text="${esc(m.roomId)}">Copy</button></div><div><span>Password</span><b>${esc(m.roomPass)}</b><button class="btn small ghost" data-act="copy" data-text="${esc(m.roomPass)}">Copy</button></div></div>` };
  if (m.status === 'live') return { label: where, main: head + ' · LIVE', sub: 'Good luck!' };
  return { label: where, main: 'Match ' + m.no + ' finished', sub: m.resultStatus === 'submitted' ? 'Results are being checked by the admin.' : 'Results will be posted soon.' };
}
let squadEdit = false, squadDraft = null, squadErrors = [], subErrors = [], pwErr = '';
// After a temporary password (registration email, admin, "forgot password") the team must choose its own.
function viewNewPassword(t, forced) {
  return `<div class="card glass" style="max-width:440px;margin:${forced ? 'auto' : '14px 0 0'}"><h${forced ? 1 : 3}>${forced ? 'Set your own password' : 'Change password'}</h${forced ? 1 : 3}>
    <p class="sub">${forced ? `Welcome, ${esc(t.name)}. You logged in with a temporary password. Choose your own to open My Team.` : 'Choose a new password for your team login.'}</p>
    ${pwErr ? `<div class="errors">${esc(pwErr)}</div>` : ''}
    <form data-form="teampw" autocomplete="off">
      <label>New password</label><input name="pw" type="password" minlength="6" maxlength="40" required autocomplete="new-password">
      <label>Type it again</label><input name="pw2" type="password" minlength="6" maxlength="40" required autocomplete="new-password">
      <p class="small muted">6 to 40 characters, no spaces.</p>
      <div class="row" style="margin-top:10px"><button class="btn">Save password</button>${forced ? '<button type="button" class="btn ghost" data-act="teamlogout">Log out</button>' : ''}</div>
    </form></div>`;
}
const playerRow = (p, label) => `<tr><td>${label}</td><td>${esc(p.name)}</td><td>${esc(p.uid)}</td><td>${maskMobile(p.mobile)}</td></tr>`;
// Players card: edit freely until the admin approves; after that, ask for a substitute.
function squadCard(t) {
  const open = t.status === 'pending' || t.status === 'waitlist';
  if (open && squadEdit) {
    const d = squadDraft || { players: t.players, subs: t.subs || [] };
    return `<div class="card"><div class="row between"><h3>Edit players</h3><button class="btn ghost small" data-act="squadEdit">Cancel</button></div>
      ${squadErrors.length ? `<div class="errors"><b>Not saved:</b><ul>${squadErrors.map(e => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
      <form data-form="teamsquad" novalidate>${d.players.map((p, i) => playerFields('p', i, p)).join('')}${subFields(d)}
        <p class="small muted">Player 1 is the captain: their email is your login.</p>
        <div class="row" style="margin-top:10px"><button class="btn">Save players</button></div></form></div>`;
  }
  return `<div class="card"><div class="row between"><h3>Players</h3><button class="btn ghost small" data-act="squadEdit" ${open ? '' : 'disabled title="Your team is approved: players are locked"'}>Edit players</button></div>
    <div class="tw"><table><thead><tr><th>#</th><th>In Game Name</th><th>UID</th><th>Mobile</th></tr></thead><tbody>
      ${t.players.map((p, i) => playerRow(p, (i + 1) + (i === 0 ? ' 👑' : ''))).join('')}${(t.subs || []).map(p => playerRow(p, 'Sub')).join('')}</tbody></table></div>
    <p class="small muted" style="margin-top:8px">${open ? 'You can change your players until the admin approves your team.' : 'Your team is approved, so players are locked. Need a change? Ask for a substitute below.'}</p></div>`;
}
function subRequestCard(t) {
  if (t.status !== 'approved') return '';
  const mine = (S.subRequests || []).filter(r => r.teamId === t.id), sub = (t.subs || [])[0];
  const outName = r => esc(t.players[r.out - 1]?.name || 'Player ' + r.out);
  return `<div class="card"><h3>Substitute request</h3><p class="small muted">A player can't play? Ask here. The organiser approves it before the change counts.</p>
    ${subErrors.length ? `<div class="errors"><b>Not sent:</b><ul>${subErrors.map(e => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
    <form data-form="subreq" novalidate>
      <label>Player who leaves</label><select name="out">${t.players.map((p, i) => `<option value="${i + 1}">${i + 1}. ${esc(p.name)}${i === 0 ? ' (captain)' : ''}</option>`).join('')}</select>
      ${playerFields('n', 0, sub || {}, { sub: true, title: 'Player who comes in', note: sub ? 'Filled with your registered substitute. Change it for someone else.' : 'If the captain leaves, the new player needs an email: it becomes your login.' })}
      <label>Reason</label><textarea name="reason" rows="2" maxlength="500" placeholder="For example: exams, phone broken"></textarea>
      <div class="row" style="margin-top:10px"><button class="btn small">Send request</button></div></form>
    ${mine.length ? `<div style="margin-top:10px">${mine.map(r => `<p class="small">• ${outName(r)} → <b>${esc(r.player.name)}</b> — ${statusBadge({ open: 'pending', approved: 'approved', rejected: 'rejected' }[r.status] || r.status)}${r.answer ? ' · ' + esc(r.answer) : ''}</p>`).join('')}</div>` : ''}
  </div>`;
}
function viewTeamDash() {
  const t = S.teams.find(x => x.code === session.teamCode);
  if (!t) { if (Cloud.on) { Cloud.refreshTeam().then(ok => ok && render()); return '<p class="muted">Loading…</p>'; } session.teamCode = null; save(); return viewMyTeamLogin(); }
  if (session.mustChange) return viewNewPassword(t, true);
  const na = nextAction(t);
  const history = S.stages.map(st => {
    const g = units(st).find(g => g.teamIds.includes(t.id)); if (!g) return '';
    const rows = g.matches.filter(m => m.resultStatus === 'approved').map(m => { const r = m.results[t.id] || {}; return `<tr><td>${m.no}</td><td>${esc(m.map)}</td><td>${r.noShow ? 'No-show' : '#' + r.place}</td><td>${r.noShow ? 0 : r.kills}</td><td><b>${r.noShow ? 0 : E.matchPoints(r.place, r.kills)}</b></td></tr>`; }).join('');
    const me = rowsOf(g).find(x => x.teamId === t.id);
    return `<h3 style="margin-top:16px">${st.name} · Group ${GL(g.label)} <span class="muted small">· rank #${me.rank} · ${me.points} pts</span></h3>
      ${rows ? `<div class="tw"><table><thead><tr><th>Match</th><th>Map</th><th>Position</th><th>Kills</th><th>Points</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">No results yet.</p>'}`;
  }).join('');
  const myMatches = S.stages.flatMap(st => st.groups.filter(g => g.teamIds.includes(t.id)).flatMap(g => g.matches.filter(m => m.resultStatus === 'approved').map(m => ({ m, st })))).reverse();   // most recent first
  return `<div class="row between"><div class="row" style="gap:14px">${avatar(t, 64)}<div><h1>${esc(t.name)} ${t.entry === 'WC' ? '<span class="badge b-wc">Wild Card</span>' : ''}</h1><p class="sub">Team ID ${esc(t.code)} ${t.slotNo ? '· Slot ' + t.slotNo : ''} · ${statusBadge(t.status)}</p></div></div>
    <button class="btn ghost small" data-act="teamlogout">Log out</button></div>
  <div class="next"><div class="label">${esc(na.label)}</div><div class="main">${esc(na.main)}</div><div class="muted">${esc(na.sub)}</div>${na.room || ''}${na.action ? '<div style="margin-top:10px">' + na.action + '</div>' : ''}</div>
  ${statCards(t)}
  ${myPath(t)}
  <div class="grid g2" style="margin-top:14px">
    ${squadCard(t)}
    <div class="card"><h3>Complaint about a result</h3><p class="small muted">Within 30 minutes of the result, with a screenshot.</p>
      ${myMatches.length ? `<form data-form="complaint"><input type="hidden" name="team" value="${t.id}">
        <label>Match</label><select name="match">${myMatches.map(({ m, st }) => `<option value="${m.id}">${st.name} · Match ${m.no}</option>`).join('')}</select>
        <label>What is wrong?</label><textarea name="reason" rows="2" required></textarea>
        <label>Screenshot *</label><input type="file" name="shot" accept="image/*" required>
        <div class="row" style="margin-top:10px"><button class="btn small">Send complaint</button></div></form>` : '<p class="muted small">Available after your first result.</p>'}
      ${S.complaints.filter(c => c.teamId === t.id).map(c => `<p class="small">• ${esc(c.reason)} — ${statusBadge(c.status)} ${c.answer ? esc(c.answer) : ''}</p>`).join('')}
    </div>
    ${subRequestCard(t)}
  </div>
  <details style="margin-top:14px"><summary class="small">Change password</summary>${viewNewPassword(t, false)}</details>
  ${teamWaCard(t)}
  <h2>Results</h2>${history || '<p class="muted">No matches yet.</p>'}`;
}

function myPath(t) {
  if (!S.stages.length || !findTeamPlace(t.id)) return '';
  const p = plan();
  const steps = p.map((ps, i) => {
    const st = S.stages[i];
    const g = st && units(st).find(x => x.teamIds.includes(t.id));
    if (!st || st.status === 'draft') return { name: ps.name, state: 'next', txt: 'Coming up' };
    if (!g) return { name: ps.name, state: 'out', txt: '—' };
    const r = rowsOf(g).find(x => x.teamId === t.id);
    const where = gName(st, g);
    if (st.status !== 'done') return { name: ps.name, state: 'live', txt: `${where} · #${r.rank}` };
    if (st.final) return { name: ps.name, state: r.rank === 1 ? 'win' : 'ok', txt: r.rank === 1 ? '🏆 Champions' : 'Finished #' + r.rank };
    return (st.qualified || []).includes(t.id) ? { name: ps.name, state: 'ok', txt: `${where} · #${r.rank} ✓` } : { name: ps.name, state: 'bad', txt: `${where} · #${r.rank} · Out` };
  });
  const cut = steps.findIndex(x => x.state === 'bad');
  const shown = cut >= 0 ? steps.slice(0, cut + 1) : steps;
  return `<div class="card glass" style="margin-top:14px"><div class="row between"><h3>Your path</h3><a class="small" href="#/bracket">Full bracket →</a></div>
    <div class="path">${shown.map(x => `<div class="pstep ${x.state}"><b>${esc(x.name)}</b><span>${esc(x.txt)}</span></div>`).join('<i></i>')}</div></div>`;
}
function teamWaCard(t) {
  const pl = findTeamPlace(t.id);
  const msgs = S.notifications.filter(n => n.teamId === t.id).slice(0, 8);
  if (!msgs.length) return '';
  return `<div class="card" style="margin-top:14px"><h3>Messages</h3>
    ${msgs.map(n => `<div style="border-top:1px solid var(--line);padding:8px 0"><div class="small muted">${new Date(n.at).toLocaleString('en-IN')}</div><div style="white-space:pre-line">${esc(n.text)}</div></div>`).join('')}</div>`;
}
function statCards(t) {
  const pl = findTeamPlace(t.id); if (!pl) return '';
  const all = S.stages.flatMap(st => units(st).filter(g => g.teamIds.includes(t.id)).map(g => rowsOf(g).find(r => r.teamId === t.id)));
  const sum = k => all.reduce((a, r) => a + r[k], 0);
  const me = rowsOf(pl.unit || pl.group).find(r => r.teamId === t.id);
  const ic = d => `<svg class="sicon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  return `<div class="grid g4" style="margin-top:14px">
    <div class="card stat">${ic('M7 3h10v3a5 5 0 0 1-4 4.9V14h3v2H8v-2h3v-3.1A5 5 0 0 1 7 6zm-4 1h3v2a3 3 0 0 0 1 2.2A4 4 0 0 1 3 6zm18 0v2a4 4 0 0 1-4 2.2A3 3 0 0 0 18 6V4zM6 18h12v3H6z')}<b>#${me.rank}</b><span>Rank in ${gName(pl.stage, pl.unit || pl.group)}</span></div>
    <div class="card stat">${ic('M12 2l2.9 6.9L22 9.3l-5.5 4.7L18.2 21 12 17.3 5.8 21l1.7-7L2 9.3l7.1-.4z')}<b>${me.points}</b><span>${esc(pl.stage.name)} points</span></div>
    <div class="card stat">${ic('M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 17.9V17h-2v2.9A8 8 0 0 1 4.1 13H7v-2H4.1A8 8 0 0 1 11 4.1V7h2V4.1A8 8 0 0 1 19.9 11H17v2h2.9A8 8 0 0 1 13 19.9zM12 10a2 2 0 1 0 2 2 2 2 0 0 0-2-2z')}<b>${sum('kills')}</b><span>Total kills</span></div>
    <div class="card stat">${ic('M18 2H6v2H2v3a4 4 0 0 0 4 4h.3A6 6 0 0 0 11 14.9V18H8v2h8v-2h-3v-3.1a6 6 0 0 0 4.7-3.9H18a4 4 0 0 0 4-4V4h-4zM4 7V6h2v3a2 2 0 0 1-2-2zm16 0a2 2 0 0 1-2 2V6h2z')}<b>${sum('booyahs')}</b><span>Booyahs</span></div></div>
    <p class="small muted" style="margin:6px 2px 0">Points and ranks update when the organiser approves or corrects a result.</p>`;
}

// ---------- public pages ----------
function stagePicker(route) {
  if (!S.stages.length) return '';
  const sel = Number(params().stage ?? S.stages.length - 1);
  return `<div class="tabs">${S.stages.map((s, i) => `<a href="#/${route}?stage=${i}" class="${i === sel ? 'on' : ''}">${s.name}</a>`).join('')}</div>`;
}
const pickStage = () => S.stages[Number(params().stage ?? S.stages.length - 1)] || curStage();
// ---------- tournament header (public pages) ----------
function tourStatus() {
  const st = curStage();
  if (!st) return S.settings.regOpen ? ['Registration open', 'b-ok'] : ['Registration closed', 'b-warn'];
  if (st.final && st.status === 'done') return ['Finished', ''];
  const live = st.groups.some(g => g.matches.some(m => m.status === 'live'));
  return live ? ['● LIVE · ' + st.name, 'b-bad'] : [st.name + (st.status === 'draft' ? ' · coming soon' : ''), 'b-acc'];
}
function allMatches() { return S.stages.flatMap(st => st.groups.flatMap(g => g.matches.map(m => ({ st, g, m })))); }
const IC = {
  pad: '<svg viewBox="0 0 24 24"><path d="M7 6h10a5 5 0 0 1 5 5v2a5 5 0 0 1-8.6 3.5L12 15l-1.4 1.5A5 5 0 0 1 2 13v-2a5 5 0 0 1 5-5zm0 3v2H5v2h2v2h2v-2h2v-2H9V9zm9.5 1a1.5 1.5 0 1 0 1.5 1.5 1.5 1.5 0 0 0-1.5-1.5z"/></svg>',
  users: '<svg viewBox="0 0 24 24"><path d="M16 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3zm0 2c-2.7 0-8 1.3-8 4v3h8v-3c0-1.1.4-2.1 1.2-3A11 11 0 0 0 8 13zm8 0c-2.7 0-8 1.3-8 4v3h16v-3c0-2.7-5.3-4-8-4z"/></svg>',
  cup: '<svg viewBox="0 0 24 24"><path d="M18 2H6v2H2v3a4 4 0 0 0 4 4h.3A6 6 0 0 0 11 14.9V18H8v2h8v-2h-3v-3.1a6 6 0 0 0 4.7-3.9H18a4 4 0 0 0 4-4V4h-4zM4 7V6h2v3a2 2 0 0 1-2-2zm16 0a2 2 0 0 1-2 2V6h2z"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><path d="M7 2h2v2h6V2h2v2h3v18H4V4h3zm-1 8v10h12V10z"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4a3 3 0 1 0 3 3 3 3 0 0 0-3-3z"/></svg>',
  coin: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 15.9V19h-2v-1.1a3.6 3.6 0 0 1-3-3.4h2a1.8 1.8 0 0 0 2 1.6c1.3 0 2-.6 2-1.4s-.6-1.2-2.4-1.6c-2-.5-3.4-1.2-3.4-3a3.2 3.2 0 0 1 2.8-3V6h2v1.1a3.3 3.3 0 0 1 2.7 3.1h-2a1.6 1.6 0 0 0-1.8-1.4c-1.1 0-1.7.5-1.7 1.2s.7 1.1 2.3 1.5c2 .5 3.5 1.2 3.5 3.2a3.3 3.3 0 0 1-3 3.2z"/></svg>',
  skull: '<svg viewBox="0 0 24 24"><path d="M12 2C7 2 3 5.6 3 10.5c0 2.6 1.2 4.6 3 5.9V20h3v-2h2v2h2v-2h2v2h3v-3.6c1.8-1.3 3-3.3 3-5.9C21 5.6 17 2 12 2zm-3.5 11a2 2 0 1 1 2-2 2 2 0 0 1-2 2zm7 0a2 2 0 1 1 2-2 2 2 0 0 1-2 2z"/></svg>'
};
// Tournament header (app style): logo, title, team avatars, meta chips, organiser, quick stats, then the section tabs.
function hero(route) {
  const [label, cls] = tourStatus();
  const teams = S.teams.filter(t => t.status === 'approved');
  const ms = allMatches(), played = ms.filter(x => x.m.resultStatus === 'approved').length;
  const kills = ms.filter(x => x.m.resultStatus === 'approved').reduce((a, x) => a + Object.values(x.m.results).reduce((b, r) => b + (r.kills || 0), 0), 0);
  const fmt = `Groups of 12: ${pathText()} teams`;
  const shown = teams.filter(t => t.entry === 'SLOT').slice(0, 4);
  const st0 = S.stages.length > 0, liveNow = ms.some(x => x.m.status === 'live');
  const tabs = [['', 'Overview', true], ['register', 'Register', !st0 && S.settings.regOpen], ['schedule', 'Matches', st0], ['groups', 'Groups', st0], ['leaderboard', 'Standings', st0], ['bracket', 'Bracket', true], ['info', 'Rules', true]].filter(t => t[2]);
  return `<section class="th">
    <div class="th-art" aria-hidden="true"></div>
    <div class="th-in">
      <div class="th-logo">${logoOk() ? `<img src="${S.settings.logo}" alt="">` : IC.cup}</div>
      <div class="th-main">
        <div class="th-title"><h1>${esc(S.settings.name)}</h1>${shown.length ? `<span class="th-avs">${shown.map(t => avatar(t, 26)).join('')}${teams.length > 4 ? `<em>+${teams.length - 4}</em>` : ''}</span>` : ''}</div>
        <div class="th-meta"><span>${IC.pad} Free Fire</span><span>${IC.users} ${usedSlots()}/${S.settings.slots} Teams (4v4 squad)</span><span>${IC.cup} ${esc(fmt)}</span>${S.settings.startDate ? `<span>${IC.cal} ${fmtDate(S.settings.startDate)}</span>` : ''}<span class="badge ${cls}">${esc(label)}</span></div>
      </div>
      <div class="th-side">${S.settings.organiser ? `<div class="th-org"><span>Organized by</span>${tlogo('org-logo')}<b>${esc(S.settings.organiser)}</b></div>` : ''}
        <div class="row">${!st0 && S.settings.regOpen ? '<a class="btn" href="#/register">Register now</a>' : liveNow ? '<a class="btn" href="#/schedule">Watch live matches</a>' : '<a class="btn" href="#/leaderboard">View standings</a>'}${st0 ? '<a class="btn ghost" href="#/bracket">Bracket</a>' : ''}${hasTeam() && S.teams.length ? '<a class="btn ghost" href="#/my-team">My Team</a>' : ''}</div></div>
    </div>
    <div class="th-stats">
      <div>${IC.coin}<b>${esc(S.settings.prize || 'Free')}</b><span>Prize pool</span></div>
      <div>${IC.users}<b>${usedSlots()}/${S.settings.slots}</b><span>Slots filled</span></div>
      <div>${IC.pad}<b>${played}${ms.length ? '/' + ms.length : ''}</b><span>Matches played</span></div>
      <div>${IC.skull}<b>${kills.toLocaleString('en-IN')}</b><span>Total kills</span></div>
    </div>
    <nav class="ptabs">${tabs.map(([h, l]) => `<a href="#/${h}" class="${(route.split('?')[0] === 'overview' ? '' : route.split('?')[0] || '') === h ? 'on' : ''}">${l}</a>`).join('')}</nav>
  </section>`;
}
// ---------- Elite UI helpers (demo site): featured next match, date-grouped match rows, sponsor strip ----------
// Start time of a match as a Date (stage start + day, plus "7:20 PM" / "19:20"), or null when the stage has no start date.
function mAt(st, m) {
  const s0 = stageStart(st); if (!s0) return null;
  const d = new Date(s0 + 'T00:00:00'); d.setDate(d.getDate() + (m.day - 1));
  const t = String(m.time || '').match(/(\d{1,2}):(\d{2})\s*([AP]M)?/i);
  if (t) { let h = +t[1] % 12; if (!t[3]) h = +t[1]; else if (t[3].toUpperCase() === 'PM') h += 12; d.setHours(h, +t[2], 0, 0); }
  return d;
}
function startsIn(d) {
  if (!d) return '';
  const min = Math.round((d - Date.now()) / 60000);
  if (min <= 0) return 'Starting now';
  const days = Math.floor(min / 1440), h = Math.floor(min % 1440 / 60), mm = min % 60;
  return 'Starts in ' + (days ? days + ' d ' + h + ' h' : h ? h + ' h ' + mm + ' min' : mm + ' min');
}
const mHref = (st, m) => m.resultStatus === 'approved' ? '#/match/' + encodeURIComponent(m.id) : '#/schedule?stage=' + S.stages.indexOf(st);
// The big "next match" strip at the top of the match lists.
function nextStrip(x) {
  if (!x) return '';
  const { st, g, m } = x;
  return `<a class="nx-strip" href="${mHref(st, m)}"><div class="nx-tag">${m.status === 'live' ? '● Live now' : 'Next match'}<b>${esc(st.final ? st.name : st.name + ' · ' + gName(st, g))}</b></div><i class="nx-sep"></i>
    <div class="nx-time">${esc(m.time)}</div><div class="nx-when"><b>${matchDate(st, m)} · Match ${m.no}${mapShown(m) ? ' · ' + esc(m.map) : ''}</b><span>${startsIn(mAt(st, m)) || 'Check in on My Team 30 minutes before'}</span></div>
    <span class="nx-go">Match details →</span></a>`;
}
// One dense row per match, grouped under a date line (like the reference's "Upcoming matches" list).
function matchRows(list, opts = {}) {
  if (!list.length) return `<p class="muted">${opts.empty || 'No matches here yet.'}</p>`;
  const days = [];
  list.forEach(x => { const k = S.stages.indexOf(x.st) + '|' + x.m.day; let d = days.find(y => y.k === k); if (!d) days.push(d = { k, x, rows: [] }); d.rows.push(x); });
  const row = ({ st, g, m }) => {
    const win = m.resultStatus === 'approved' && m.results ? Object.entries(m.results).find(([, r]) => r.place === 1) : null;
    const kills = m.resultStatus === 'approved' && m.results ? Object.values(m.results).reduce((a, r) => a + (r.noShow ? 0 : r.kills || 0), 0) : 0;
    const stat = m.status === 'live' ? '<span class="mr-lv">Live</span><small>In progress</small>'
      : m.resultStatus === 'approved' ? `<span class="mr-ok">Result</span><small>${kills} kills</small>`
      : m.resultStatus === 'submitted' ? '<span>Checking</span><small>Result sent</small>'
      : m.resultStatus === 'skipped' ? '<span>Not needed</span><small>&nbsp;</small>'
      : `<span>${esc(m.time)}</span><small>${m.status === 'room' ? 'Room released' : m.status === 'checkin' ? 'Check-in open' : 'Scheduled'}</small>`;
    const who = win ? `<span class="mr-win">🏆 ${tname(win[0])}</span>` : `${g.teamIds.slice(0, 7).map(id => avatar(team(id), 24)).join('')}<em>${g.teamIds.length} teams</em>`;
    return `<a class="mr${m.status === 'live' ? ' is-live' : ''}" href="${mHref(st, m)}"><span class="mr-st">${esc(st.name)}<b>${st.final ? 'Grand Final' : gName(st, g)}</b></span>
      <span class="mr-no">Match ${m.no}</span><span class="mr-avs">${who}</span><span class="mr-map">${mapShown(m) ? esc(m.map) : 'Map TBA'}</span>
      <span class="mr-stat">${stat}</span><span class="mr-go">→</span></a>`;
  };
  return days.map(d => `<div class="mr-day">${opts.noStage ? '' : esc(d.x.st.name) + ' · '}${matchDate(d.x.st, d.x.m)}</div><div class="mr-list">${d.rows.map(row).join('')}</div>`).join('');
}
// Sponsors from Admin → Ads & sponsors as a logo strip (visible during the whole tournament, not only before the start).
function sponsorStrip() {
  const sp = sponsorsList().filter(s => s.active && s.name && spLogoOk(s.logo));
  if (!sp.length) return '';
  return `<div class="card sp-strip"><span>Partners</span>${sp.map(s => adLinkOk(s.link)
    ? `<a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer sponsored" title="${esc(s.name)}"><img src="${esc(s.logo)}" alt="">${esc(s.name)}</a>`
    : `<div title="${esc(s.name)}"><img src="${esc(s.logo)}" alt="">${esc(s.name)}</div>`).join('')}</div>`;
}
function viewOverview() {
  const st = curStage();
  const ms = allMatches();
  const sIdx = x => S.stages.indexOf(x);
  const byTime = (a, b) => sIdx(a.st) - sIdx(b.st) || a.m.day - b.m.day || a.m.time.localeCompare(b.m.time) || a.st.groups.indexOf(a.g) - b.st.groups.indexOf(b.g);
  const live = ms.filter(x => x.m.status === 'live');
  const upcoming = ms.filter(x => x.st.status === 'published' && !mDone(x.m) && x.m.status !== 'live' && x.m.resultStatus !== 'skipped').sort(byTime).slice(0, 6);
  const recent = ms.filter(x => x.m.resultStatus === 'approved').sort(byTime).slice(-4).reverse();
  // Every match card opens something: the result when it is published, otherwise that stage's schedule.
  const matchCard = ({ st, g, m }) => {
    const top = m.results ? Object.entries(m.results).filter(([, r]) => r.place === 1)[0] : null;
    const href = m.resultStatus === 'approved' ? '#/match/' + encodeURIComponent(m.id) : '#/schedule?stage=' + sIdx(st);
    return `<a class="mcard${m.status === 'live' ? ' is-live' : ''}" href="${href}" data-map="${mapShown(m) ? esc(String(m.map).toLowerCase().replace(/\s+/g, '-')) : ''}"><div class="row between"><span class="small muted">${st.final ? gName(st, g) : st.name + ' · ' + gName(st, g)}</span>${matchBadge(m)}</div>
      <div class="mtitle">Match ${m.no}${mapShown(m) ? ' · ' + esc(m.map) : ''}</div><div class="small muted">${matchDate(st, m)} · ${m.time}</div>
      ${top ? `<div class="small" style="margin-top:6px">🏆 Booyah: ${tname(top[0])}</div>` : `<div class="avs">${g.teamIds.slice(0, 8).map(id => avatar(team(id), 22)).join('')}${g.teamIds.length > 8 ? `<span class="small muted">+${g.teamIds.length - 8}</span>` : ''}</div>`}
      <span class="mc-go">${m.resultStatus === 'approved' ? 'Check result →' : 'Schedule →'}</span></a>`;
  };
  const more = (href, label) => `<a class="ov-more" href="${href}">${label} →</a>`;
  // Tournament path: one card per stage of the bracket, each opening that stage in the bracket.
  const p = plan(), nextAt = S.stages.findIndex(x => x.status !== 'done');
  const pathCards = p.map((ps, i) => {
    const b = S.stages[i], teams = ps.sizes.reduce((a, n) => a + n, 0);
    const isLive = b && b.status === 'published' && ms.some(x => x.st === b && x.m.status === 'live');
    const [lab, cls] = !b || b.status === 'draft' ? (i === (nextAt < 0 ? S.stages.length : nextAt) ? ['Up next', 'b-acc'] : ['Coming soon', ''])
      : b.status === 'done' ? ['Finished', 'b-ok'] : isLive ? ['● Live now', 'b-bad'] : ['In progress', 'b-acc'];
    const href = b && b.status !== 'draft' ? '#/bracket?phase=' + i : '#/bracket';
    return `<a class="ov-stage${b === st ? ' is-cur' : ''}${b && b.status === 'done' ? ' is-done' : ''}" href="${href}">
      <span class="ov-step">${ps.final ? '🏆 Final' : 'Stage ' + (i + 1)}</span><b>${esc(ps.name)}</b>
      <span class="small muted">${teams} teams · ${ps.final ? '1 lobby' : ps.sizes.length + ' groups'}${ps.wcJoin ? ` · +${ps.wcJoin} Wild Cards` : ''}</span>
      <span class="badge ${cls}">${lab}</span></a>`;
  }).join('<i class="ov-arrow" aria-hidden="true"></i>');
  // Groups of the current stage, each with its leader and how many matches are played.
  const col = st && st.status !== 'draft' ? bracketCols()[sIdx(st)] : null;
  const groups = col && !col.tbd ? col.groups : [];
  const groupCards = groups.slice(0, 8).map(gr => {
    const lead = gr.all[0];
    return `<a class="ov-group${gr.mine ? ' is-mine' : ''}" href="#/bracket?phase=${sIdx(st)}"><div class="row between"><b>${esc(gr.label)}</b><span class="small muted">${gr.played}/${gr.total} played</span></div>
      <div class="bar"><i style="width:${gr.total ? Math.round(gr.played / gr.total * 100) : 0}%"></i></div>
      <div class="small">${lead && gr.played ? `Leader: ${tname(lead.teamId)} <b>${lead.points} pts</b>` : `<span class="muted">${gr.when ? 'Starts ' + esc(gr.when) : 'Not started'}</span>`}</div></a>`;
  }).join('');
  // Tournament-wide team totals for the "top performers" cards.
  const tot = {};
  ms.filter(x => x.m.resultStatus === 'approved').forEach(({ m }) => Object.entries(m.results).forEach(([id, r]) => {
    const t = tot[id] = tot[id] || { id, kills: 0, booyahs: 0, matches: 0 };
    t.matches++; if (!r.noShow) { t.kills += r.kills; if (r.place === 1) t.booyahs++; }
  }));
  const list = Object.values(tot);
  const topBy = k => list.slice().sort((a, b) => b[k] - a[k]).slice(0, 5);
  const perf = (title, k, unit) => `<div class="card"><h3>${title}</h3>${list.length ? topBy(k).map((x, i) => `<div class="prow"><span class="rk">${i + 1}</span>${tname(x.id)}<b>${x[k]}<span class="muted small"> ${unit}</span></b></div>`).join('') : '<p class="muted small">After the first results.</p>'}</div>`;
  const ranking = st && st.status !== 'draft' ? overallRows(st).slice(0, 10) : [];
  let champ = '';
  if (st && st.final && st.status === 'done') { const r = finalRows(st); champ = `<div class="champion" style="margin-bottom:16px">${avatar(team(r[0].teamId), 64)}<span class="muted">🏆 Champion</span><b>${esc(team(r[0].teamId).name)}</b><span>${r[0].points} points</span></div>`; }
  const links = [['schedule', 'Matches', 'Full schedule and results'], ['groups', 'Group Stage', 'Every group and its teams'], ['leaderboard', 'Standings', 'Points table'], ['bracket', 'Bracket', 'Road to the Grand Final'], ['info', 'Rules', 'Points and match rules']];
  return `${champ}
  ${live.length ? `<div class="ov-head"><h2><span class="dot-live"></span> Live now</h2>${more('#/schedule?stage=' + sIdx(live[0].st), 'All matches')}</div>${matchRows(live)}` : ''}
  ${sponsorStrip()}
  <div class="ov-head"><h2>Tournament path</h2>${more('#/bracket', 'Full bracket')}</div>
  <div class="ov-path">${pathCards}</div>
  <div class="grid ov">
    <div>
      <div class="ov-head"><h2>${upcoming.length ? 'Upcoming matches' : recent.length ? 'Latest results' : 'Matches'}</h2>${S.stages.length ? more('#/schedule' + (st ? '?stage=' + sIdx(st) : ''), 'All matches') : ''}</div>
      ${upcoming.length ? nextStrip(upcoming[0]) + matchRows(upcoming.slice(1)) : recent.length ? matchRows(recent) : '<p class="muted">The schedule appears when groups are published.</p>'}
      ${groupCards ? `<div class="ov-head"><h2>Groups · ${esc(st.name)}</h2>${more('#/groups', 'Group Stage')}</div><div class="grid g2">${groupCards}</div>${groups.length > 8 ? `<p class="small muted" style="margin-top:8px">+${groups.length - 8} more groups in ${more('#/groups', 'Group Stage')}</p>` : ''}` : ''}
      <div class="ov-head"><h2>${st && st.status !== 'draft' ? 'Top teams · ' + esc(st.name) : 'Get ready'}</h2>${ranking.length ? more('#/leaderboard', 'Full standings') : ''}</div>
      ${ranking.length ? `<div class="card lb"><div class="tw"><table><thead><tr><th>#</th><th>Team</th><th>Group</th><th>${BOOYAH}</th><th>Kills</th><th>Total</th></tr></thead><tbody>
        ${ranking.map((r, i) => `<tr class="${fxClass(r.teamId).trim()}"><td class="rk">${i + 1}</td><td>${tname(r.teamId)}</td><td>${GL(r.group)}</td><td>${r.booyahs}</td><td>${r.kills}</td><td><b>${r.points}</b></td></tr>`).join('')}</tbody></table></div></div>` : `<div class="grid g2">${countdownCard() || '<div class="card glass"><div class="eyebrow">Status</div><div class="prize" style="font-size:26px">Groups coming soon</div></div>'}
          <div class="card glass"><div class="eyebrow">Slots</div><div class="prize" style="font-size:30px">${usedSlots()}<span class="muted" style="font-size:16px"> / ${S.settings.slots}</span></div><div class="bar" style="margin:10px 0"><i style="width:${Math.min(100, usedSlots() / S.settings.slots * 100)}%"></i></div>${!S.stages.length && S.settings.regOpen ? '<a class="btn" href="#/register">Register your team</a>' : ''}</div></div>`}
    </div>
    <div>
      <h2>Quick links</h2>
      <div class="card ov-links">${links.map(([h, l, d]) => `<a href="#/${h}"><b>${l}</b><span class="small muted">${d}</span><i aria-hidden="true">→</i></a>`).join('')}</div>
      <h2>Top performers</h2>
      <div class="grid">${perf('Most kills', 'kills', 'kills')}${perf('Most Booyahs', 'booyahs', '🏆')}</div>
      <div class="card glass prize-card" style="margin-top:14px"><div class="eyebrow">Prize pool</div><div class="prize">${esc(S.settings.prize || 'Free entry')}</div><a class="small" href="#/info">Rules & points →</a></div>
    </div>
  </div>`;
}
// ---------- bracket (team journey, knockout-poster style) ----------
const TROPHY = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#b9adff"/><stop offset=".5" stop-color="#7b61ff"/><stop offset="1" stop-color="#5a43d6"/></linearGradient></defs><path fill="url(#tg)" d="M18 6h28v6h10v6c0 8-6 14-13 15a14 14 0 0 1-8 7v7h9v7H20v-7h9v-7a14 14 0 0 1-8-7C14 32 8 26 8 18v-6h10zm-4 12c0 4 3 8 6 9V18zm36 0h-6v9c3-1 6-5 6-9z"/></svg>';
function myTeamId() { const t = session.teamCode && S.teams.find(x => x.code === session.teamCode); return t ? t.id : null; }
function bracketCols() {
  const p = plan(), me = myTeamId(), cols = [];
  p.forEach((ps, i) => {
    const st = S.stages[i];
    if (!st || st.status === 'draft') { cols.push({ name: ps.name, final: ps.final, tbd: true, count: ps.sizes.length, wc: ps.wcJoin }); return; }
    const groups = units(st).map(g => {
      const rows = rowsOf(g);
      // A paired group's matches are in its two lobbies.
      const ms = lobbiesOf(st, g).flatMap(x => x.matches).sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
      const played = ms.filter(m => m.resultStatus === 'approved').length;
      const shown = st.status === 'done' && !st.final ? rows.filter(r => (st.qualified || []).includes(r.teamId)) : rows;
      const days = [...new Set(ms.map(m => m.day))];
      return { label: gName(st, g), rows: shown, all: rows, played, total: ms.length, mine: g.teamIds.includes(me),
        when: !ms.length ? '' : (days.length > 1 ? matchDate(st, ms[0]) + ' – ' + matchDate(st, ms[ms.length - 1]) : matchDate(st, ms[0])) + ', ' + ms[0].time, idx: units(st).indexOf(g) };
    });
    cols.push({ name: st.name, final: st.final, done: st.status === 'done', groups, wc: st.wcJoin || 0 });
  });
  return cols;
}
let bracketQuery = '';
function viewBracketTeams() {
  const phase = params().phase || 'summary';
  const wc = phase === 'wc';
  const st = phase === 'summary' || phase === 'poster' || phase === 'road' || wc ? null : S.stages[Number(phase)];
  const tabs = `<div class="ph-tabs"><a href="#/bracket" class="${phase === 'summary' ? 'on' : ''}"><b>Summary</b><span>${S.stages.length ? S.stages[0].entering + wcTeams().length + ' teams' : 'Coming soon'}</span></a>
    <a href="#/bracket?phase=road" class="${phase === 'road' ? 'on' : ''}"><b>Road map</b><span>Top to bottom</span></a>
    <a href="#/bracket?phase=poster" class="${phase === 'poster' ? 'on' : ''}"><b>Poster</b><span>Wide view</span></a>
    ${plan().some(x => x.wcJoin) || S.stages.some(x => x.wcJoin) ? `<a href="#/bracket?phase=wc" class="${wc ? 'on' : ''}"><b>★ Wild Card entry</b><span>Route into ${esc(plan().find(x => x.wcJoin)?.name || 'a later stage')}</span></a>` : ''}
    ${S.stages.map((x, i) => `<a href="#/bracket?phase=${i}" class="${st === x ? 'on' : ''}"><b><i class="dot-${x.status}"></i>${esc(x.name)}${x.wcJoin ? ' <em class="lx-wc-tag">★ WC</em>' : ''}</b><span>${x.final ? '12 teams' : x.groups.length + ' groups'}${x.wcJoin ? ' · +' + x.wcJoin + ' Wild Cards' : ''}</span></a>`).join('')}</div>`;
  const search = S.stages.length && !wc ? `<div class="ph-search"><input type="search" placeholder="Search your team" value="${esc(bracketQuery)}" data-act="bsearch" aria-label="Search team"></div>` : '';
  return `<div class="row between ph-bar">${tabs}${search}</div>${wc ? viewWcRoute() : phase === 'poster' ? viewBracketPoster() : phase === 'road' ? viewRoadmap(false) : st ? viewPools(st) : viewColBracket() + (S.stages.length ? finalStandings() : '')}`;
}
// Column bracket (reference: left-to-right rounds, small header pills, boxed slots with a score chip).
// One column per stage; each box is a group with its top teams and points.
function viewColBracket() {
  const p = plan(), me = myTeamId();
  const q = bracketQuery.trim().toLowerCase();
  const MAXBOX = 8;
  const cols = p.map((ps, i) => {
    const b = S.stages[i] && S.stages[i].status !== 'draft' ? S.stages[i] : null;
    const mt = b ? (b.matchCount || ps.matches) : ps.matches, topN = b && !b.final ? b.topN : ps.topN;
    const head = `${esc(ps.name)} <em>(${ps.final ? 'MT ' + mt : 'Top ' + topN + ' · MT ' + mt})</em>`;
    let boxes = '';
    if (b) {
      const list = units(b).map((g, gi) => ({ g, gi, rows: rowsOf(g) }));
      const hit = list.filter(x => (me && x.g.teamIds.includes(me)) || (q && x.g.teamIds.some(id => (team(id)?.name || '').toLowerCase().includes(q))));
      const pick = (hit.length ? hit.concat(list.filter(x => !hit.includes(x))) : list).slice(0, ps.final ? units(b).length : MAXBOX);
      const show = ps.final ? 12 : Math.min(3, topN || 3);
      boxes = pick.map(({ g, gi, rows }) => {
        const done = g.matches.filter(m => m.resultStatus === 'approved').length;
        const top = rows.slice(0, show);
        const extra = me && !top.some(r => r.teamId === me) && rows.find(r => r.teamId === me);
        const line = (r) => { const q2 = !ps.final && r.rank <= topN, mine = r.teamId === me; return `<div class="cb-row${mine ? ' me' : ''}${q && (team(r.teamId)?.name || '').toLowerCase().includes(q) ? ' hit' : ''}"><span class="cb-seed">${r.rank}</span>${tname(r.teamId)}<b class="${q2 || (ps.final && r.rank === 1 && b.status === 'done') ? 'on' : ''}">${done ? r.points : '–'}</b></div>`; };
        return `<div class="cb-box"><span class="cb-no">${ps.final ? '★' : gi + 1}</span><a class="cb-h" href="#/leaderboard?stage=${i}">${gName(b, g)} <span>${done}/${g.matches.length}</span></a>${top.map(line).join('')}${extra ? '<div class="cb-gap">⋯</div>' + line(extra) : ''}${!ps.final && g.teamIds.length > show ? `<div class="cb-more">+${g.teamIds.length - show} more teams</div>` : ''}</div>`;
      }).join('') + (!ps.final && units(b).length > MAXBOX ? `<a class="cb-all" href="#/bracket?phase=${i}">Show all ${units(b).length} groups →</a>` : '');
    } else {
      const n = Math.min(ps.final ? 1 : ps.sizes.length, ps.final ? 1 : 4);
      boxes = Array.from({ length: n }, (_, k) => `<div class="cb-box tbd"><span class="cb-no">${ps.final ? '★' : k + 1}</span><div class="cb-h">${ps.final ? (ps.sizes.length > 1 ? esc(ps.name) + ' · Group ' + (k + 1) : esc(ps.name)) : 'Group ' + (k + 1)} <span>TBD</span></div>${'<div class="cb-row"><span class="cb-seed">–</span><span class="muted">To be decided</span><b>–</b></div>'.repeat(2)}</div>`).join('') + (!ps.final && ps.sizes.length > n ? `<div class="cb-more">+${ps.sizes.length - n} more groups</div>` : '');
    }
    return `<div class="cb-col${ps.final ? ' final' : ''}"><div class="cb-pill">${head}</div>${ps.wcJoin ? `<div class="cb-wc">★ ${ps.wcJoin} Wild Cards join</div>` : ''}${boxes}</div>`;
  }).join('');
  return `<div class="cb-scroll"><div class="cb">${cols}</div></div>`;
}
// Roadmap: the whole tournament, top to bottom. Used on the public Bracket page and the admin Stages page.
function viewRoadmap(admin) {
  const p = plan();
  const rows = p.map((ps, i) => {
    const b = S.stages[i], live = b && b.status === 'published', done = b && b.status === 'done';
    const entering = b ? b.entering : ps.entering, groups = b ? units(b).length : ps.sizes.length;
    const mt = b ? (b.matchCount || ps.matches) : ps.matches, topN = ps.topN, extra = ps.extra || 0;
    const adv = b && done && !ps.final ? (b.qualified || []).length : ps.advancing;
    const state = done ? ['Completed', 'b-ok'] : live ? ['Live', 'b-bad'] : b ? ['Draft', 'b-warn'] : ['Coming up', ''];
    const champ = b && ps.final && done ? finalRows(b)[0] : null;
    const date = b && stageStart(b) ? matchDate(b, { day: 1 }) : '';
    return `<div class="rm-step${live ? ' live' : ''}${done ? ' done' : ''}${ps.final ? ' final' : ''}">
      <div class="rm-no">${ps.final ? '★' : String(i + 1).padStart(2, '0')}</div>
      <div class="rm-card"><div class="rm-main"><div class="rm-name">${esc(ps.name)} <span class="badge ${state[1]}">${state[0]}</span></div>
          <div class="rm-facts"><span><b>${entering}</b> teams</span><span><b>${groups}</b> group${groups > 1 ? 's' : ''}</span><span><b>MT ${mt}</b> matches each</span>${date ? `<span>${date}</span>` : ''}${ps.final && rushOn() ? `<span>Champion Rush · ${rushTarget()} pts</span>` : ''}</div></div>
        <div class="rm-out">${ps.final ? (champ ? `<span class="rm-champ">Champion</span>${tname(champ.teamId)}` : '<span class="rm-champ">Champion</span><span class="muted">To be decided</span>') : `<span class="rm-top">Top ${topN}</span><span class="muted small">per group qualify${extra ? ` + ${extra} best ${ordinal(topN + 1)}` : ''}</span>`}</div>
        ${b && b.status !== 'draft' ? `<a class="btn ghost small" href="${admin ? '#/leaderboard?stage=' + i : '#/bracket?phase=' + i}">View</a>` : ''}</div>
      ${ps.wcJoin ? `<div class="rm-wc"><b>★ ${ps.wcJoin} Wild Cards</b><span>join here</span></div>` : ''}
    </div>${ps.final ? '' : `<div class="rm-link"><i></i><span><b>${adv}</b> teams advance${extra && !(b && done) ? ` (Top ${topN} of every group + the ${extra} best ${ordinal(topN + 1)}-placed teams)` : ''}</span></div>`}`;
  }).join('');
  return `<div class="rm">${rows}</div>`;
}
// Two-lane route: Wild Card entry above, main tournament below, a dashed gold line where the Wild Cards join.
function viewWcRoute() {
  // Before groups exist, plan from the slot limit (e.g. 252), not from the few teams registered so far.
  const p = plan(), j = p.findIndex(x => x.wcJoin), n = p.length;
  const js = j >= 0 ? p[j] : null, wcN = js ? js.wcJoin : 0;
  const built = i => S.stages[i] && S.stages[i].status !== 'draft' ? S.stages[i] : null;
  const state = i => { const b = built(i); return b ? (b.status === 'done' ? ['Completed', 'done'] : ['Live', 'live']) : ['Coming up', 'next']; };
  // Wild Card team names appear only once their stage is published (before that they are private).
  const joined = js && built(j) ? built(j).groups.flatMap(g => g.teamIds).filter(id => team(id)?.entry === 'WC') : [];
  const slots = Array.from({ length: wcN }, (_, k) => joined[k] ? `<span class="rt-chip named">${avatar(team(joined[k]), 18)}${esc(team(joined[k]).name)}</span>` : `<span class="rt-chip">★ Wild Card ${k + 1}</span>`).join('');
  const cards = (ps, i) => {
    const b = built(i), sizes = b ? b.groups.map(g => g.teamIds.length) : ps.sizes, labels = b ? b.groups.map(g => GL(g.label)) : sizes.map((_, k) => String.fromCharCode(65 + (k % 26)));
    const rule = ps.final ? 'Final ranking' : qualText(ps.topN, ps.extra) + ' qualify';
    return sizes.slice(0, 2).map((z, k) => `<div class="rt-card${i === j ? ' wc' : ''}"><b>${ps.final ? (sizes.length > 1 ? esc(ps.name) + ' · Group ' + (k + 1) : esc(ps.name)) : 'Group ' + labels[k]}</b><span>${z} teams · ${rule}</span></div>`).join('')
      + (sizes.length > 2 ? `<div class="rt-more">+${sizes.length - 2} more groups</div>` : '');
  };
  const cols = `grid-template-columns:repeat(${n}, minmax(168px, 1fr))`;
  return `<div class="rt">
    <div class="rt-scroll"><div class="rt-inner" style="--n:${n}">
      <div class="rt-lane wc"><div class="rt-lane-h"><b>★ Wild Card entry</b><span>${wcN ? `${wcN} invited teams · they skip the early stages and join ${esc(js.name)}` : 'No Wild Cards set for this tournament'}</span></div></div>
      <div class="rt-grid" style="${cols}">
        ${p.map((ps, i) => i === j ? `<div class="rt-wcbox"><div class="rt-wcbox-h"><b>Wild Card teams</b><span>${wcN} teams · invited by the organiser</span></div><div class="rt-chips">${slots}</div>
          <div class="rt-steps"><span>Invite</span><i>→</i><span>Register</span><i>→</i><span>Approved</span><i>→</i><span>Placed in ${esc(js.name)}</span></div></div>` : '<div></div>').join('')}
      </div>
      ${js ? `<div class="rt-grid rt-link-row" style="${cols}">${p.map((ps, i) => i === j ? `<div class="rt-link"><span class="rt-pill">${wcN} WILD CARDS → ${esc(js.name.toUpperCase())}</span></div>` : '<div></div>').join('')}</div>` : ''}
      <div class="rt-lane main"><div class="rt-lane-h"><b>Main tournament</b><span>${p[0].entering} teams entering · ${p[n - 1].entering} in the Grand Final</span></div></div>
      <div class="rt-grid rt-stages" style="${cols}">
        ${p.map((ps, i) => { const [lbl, cls] = state(i); return `<div class="rt-col${i === j ? ' wc' : ''}">
          <div class="rt-col-h"><b>${esc(ps.name)}${i === j ? ' <em class="lx-wc-tag">★ +' + wcN + ' WC</em>' : ''}</b><span>${ps.entering} teams · ${ps.sizes.length} group${ps.sizes.length > 1 ? 's' : ''} · <i class="st-${cls}">${lbl}</i></span></div>
          ${cards(ps, i)}
          ${i === j ? `<div class="rt-merge">${ps.entering - wcN} qualified + ${wcN} Wild Card${wcN > 1 ? 's' : ''}</div>` : ''}
          ${i < n - 1 ? '<i class="rt-arrow" aria-hidden="true">→</i>' : ''}</div>`; }).join('')}
      </div>
    </div></div>
    <p class="small muted" style="margin:10px 4px 0">${joined.length ? 'Wild Card teams are shown in their groups now that ' + esc(js.name) + ' is published.' : 'Wild Card team names stay private until the organiser places them and publishes ' + esc(js ? js.name : 'their stage') + '.'}</p>
  </div>`;
}
// start.gg-style pool list for one stage: status, qualified chips with arrows, "+N more".
function viewPools(st) {
  const q = bracketQuery.trim().toLowerCase(), me = myTeamId(), next = S.stages[st.index + 1];
  const statusOf = g => { const d = g.matches.filter(m => m.resultStatus === 'approved').length; return st.status === 'draft' ? ['Upcoming', ''] : d === g.matches.length ? ['Complete', 'b-ok'] : d ? ['In progress', 'b-acc'] : ['Not started', '']; };
  const groups = units(st).filter(g => !q || g.teamIds.some(id => (team(id)?.name || '').toLowerCase().includes(q)));
  const adv = st.final ? 'Final ranking' : `Top ${st.topN}/group${st.extra ? ` + ${st.extra} best ${ordinal(st.topN + 1)}` : ''} → ${next ? esc(next.name) : 'next stage'}`;
  return `<div class="card glass ph-head"><div class="row between"><div><h2 style="margin:0">${esc(st.name)}</h2>
      <div class="ph-facts"><span>${units(st).length} group${units(st).length > 1 ? 's' : ''}</span><span>${st.entering} teams</span>${st.wcJoin ? `<span>incl. ${st.wcJoin} Wild Cards</span>` : ''}<span>${adv}</span></div></div>
      <span class="badge ${st.status === 'done' ? 'b-ok' : st.status === 'published' ? 'b-acc' : ''}">${st.status === 'done' ? 'Complete' : st.status === 'published' ? 'Live' : 'Upcoming'}</span></div></div>
    ${groups.length ? groups.map(g => {
      const rows = rowsOf(g), [sl, sc] = statusOf(g);
      const hit = id => q && (team(id)?.name || '').toLowerCase().includes(q);
      const shownIds = [...rows.slice(0, st.final ? 12 : st.topN).map(r => r.teamId), ...rows.filter(r => hit(r.teamId) || r.teamId === me).map(r => r.teamId)].filter((v, i, a) => a.indexOf(v) === i);
      return `<div class="pool${g.teamIds.includes(me) ? ' mine' : ''}"><div class="pool-h"><b>${gName(st, g)}</b><span class="badge ${sc}">${sl}</span>
          <a class="small" href="#/leaderboard?stage=${st.index}">Full table →</a></div>
        <div class="chips">${shownIds.map(id => { const r = rows.find(x => x.teamId === id), up = st.status === 'done' && (st.qualified || []).includes(id), top = !st.final && r.rank <= st.topN;
          return `<span class="tchip${up || (st.final && r.rank === 1 && st.status === 'done') ? ' up' : top && st.status !== 'done' ? ' lead' : ''}${hit(id) ? ' hit' : ''}${id === me ? ' me' : ''}">${avatar(team(id), 18)}<span>${esc(team(id).name)}</span>${team(id).entry === 'WC' ? '<b class="lx-wcchip">WC</b>' : ''}${g.matches.some(m => m.resultStatus === 'approved') ? `<em>${r.points}</em>` : ''}${up ? '<i>→</i>' : ''}</span>`; }).join('')}
          ${rows.length > shownIds.length ? `<span class="more">+${rows.length - shownIds.length} more</span>` : ''}</div></div>`;
    }).join('') : `<p class="muted">No group has a team called “${esc(bracketQuery)}”.</p>`}`;
}
// VLR-style final placements under the bracket once the Grand Final is done.
function finalStandings() {
  const last = S.stages[S.stages.length - 1];
  if (!last.final || last.status !== 'done') return '';
  const rows = finalRows(last);
  const medal = ['🥇', '🥈', '🥉'];
  return `<h2 style="margin-top:26px">Final standings</h2><div class="card glass"><div class="tw"><table><thead><tr><th>Place</th><th>Team</th><th>${BOOYAH}</th><th>Kills</th><th>Points</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.rank <= 3 ? 'podium p' + r.rank : ''}"><td class="rk">${medal[r.rank - 1] || r.rank + (r.rank > 3 ? 'th' : '')}</td><td>${tname(r.teamId)}</td><td>${r.booyahs}</td><td>${r.kills}</td><td><b>${r.points}</b></td></tr>`).join('')}</tbody></table></div></div>`;
}
function viewBracketPoster() {
  if (!S.stages.length) return `<div class="lx lx-empty"><h2 class="lx-title">${esc(S.settings.name)}</h2><p>The bracket appears when the first groups are published.</p></div>`;
  const cols = bracketCols(), me = myTeamId();
  const last = S.stages[S.stages.length - 1];
  const champ = last.final && last.status === 'done' ? finalRows(last)[0] : null;
  const stageOf = name => S.stages.find(x => x.name === name);
  const isWc = id => team(id)?.entry === 'WC';
  const plate = (r, side, score, hi) => `<div class="lx-plate ${side}${hi ? ' hi' : ''}${r.teamId === me ? ' me' : ''}${isWc(r.teamId) ? ' wc' : ''}">${avatar(team(r.teamId), 22)}<span>${esc(team(r.teamId)?.name || '')}</span>${isWc(r.teamId) ? '<b class="lx-wcchip">WC</b>' : ''}<i>${score}</i></div>`;
  // Wild Card roadmap: a gold entry block at the top of the stage where the Wild Cards join (split across both halves).
  const wcBlock = (c, side, ids, count) => `<div class="lx-wc ${side}"><div class="lx-wc-h">★ Wild Card entry</div>
    ${ids && ids.length ? ids.map(id => `<div class="lx-plate ${side} wc${id === me ? ' me' : ''}">${avatar(team(id), 22)}<span>${esc(team(id)?.name || '')}</span><b class="lx-wcchip">WC</b></div>`).join('')
      : `<div class="lx-wc-n">+${count} Wild Card team${count === 1 ? '' : 's'}</div>`}
    <div class="lx-wc-to">Join ${esc(c.name)} ↓</div></div>`;
  const block = (g, c, side) => {
    const st = stageOf(c.name), rows = c.done ? g.rows : g.all;
    return `<div class="lx-blk${g.mine ? ' mine' : ''}" data-col><div class="lx-lbl">${esc(GL(g.label))} <em>${g.played}/${g.total}</em></div>
      ${rows.slice(0, 3).map(r => plate(r, side, g.played ? r.points : '–', g.played && st?.status === 'done')).join('')}
      ${rows.length > 3 ? `<div class="lx-more">+${rows.length - 3} more</div>` : ''}</div>`;
  };
  const summary = (gs, c, side) => {
    const teams = gs.reduce((a, g) => a + g.all.length, 0), q = c.done ? gs.reduce((a, g) => a + g.rows.length, 0) : null, mine = gs.find(g => g.mine);
    const idx = S.stages.findIndex(x => x.name === c.name);
    return `<a class="lx-blk lx-sum" data-col href="#/bracket?phase=${idx}"><div class="lx-lbl">${gs.length} groups <em>View →</em></div>
      <div class="lx-plate ${side} hi"><span>Teams</span><i>${teams}</i></div><div class="lx-plate ${side}"><span>${q != null ? 'Qualified' : 'Playing'}</span><i>${q != null ? q : '…'}</i></div></a>${mine ? block(mine, c, side) : ''}`;
  };
  const tbd = (n, side) => Array.from({ length: n }, () => `<div class="lx-blk tbd" data-col><div class="lx-lbl">TBD</div><div class="lx-plate ${side}"><span>Qualified teams</span><i>–</i></div></div>`).join('');
  // Split every stage's groups into a left and a right half that meet at the Grand Final.
  const sideCols = side => cols.filter(c => !c.final).map(c => {
    if (c.tbd) {
      const n = Math.ceil(c.count / 2), k = side === 'L' ? n : c.count - n;
      const w = c.wc ? (side === 'L' ? Math.ceil(c.wc / 2) : Math.floor(c.wc / 2)) : 0;
      return { c, html: (w ? wcBlock(c, side, null, w) : '') + tbd(Math.min(Math.max(k, 1), 3), side) };
    }
    const half = Math.ceil(c.groups.length / 2), gs = side === 'L' ? c.groups.slice(0, half) : c.groups.slice(half);
    const wcIds = c.wc ? gs.flatMap(g => g.all.map(r => r.teamId)).filter(isWc) : [];
    return { c, html: (wcIds.length ? wcBlock(c, side, wcIds) : '') + (gs.length > 3 ? summary(gs, c, side) : gs.map(g => block(g, c, side)).join('')) };
  });
  const L = sideCols('L'), R = sideCols('R').reverse();
  const fst = S.stages.find(x => x.final && x.status !== 'draft'), finN = plan().slice(-1)[0]?.entering || 12;
  const fg = fst ? { all: finalRows(fst), played: fst.groups.reduce((a, g) => a + g.matches.filter(m => m.resultStatus === 'approved').length, 0) } : null;
  const col = (x, side) => `<div class="lx-col" data-side="${side}"><div class="lx-stack">${x.html}</div></div>`;
  const head = c => esc(c.name) + (c.wc ? ` <span class="lx-wc-tag">★ +${c.wc} WC</span>` : '');
  const heads = [...L.map(x => head(x.c)), esc(plan().slice(-1)[0]?.name || 'Grand Final'), ...R.map(x => head(x.c))];
  return `<div class="lx">
    <div class="lx-rays" aria-hidden="true"></div>
    <h2 class="lx-title">${esc(S.settings.name)} ${new Date(S.settings.startDate || Date.now()).getFullYear()}</h2>
    <div class="lx-scroll"><div class="lx-grid" style="grid-template-columns:repeat(${L.length},minmax(176px,1fr)) minmax(230px,1.2fr) repeat(${R.length},minmax(176px,1fr))">
      ${heads.map(h => `<div class="lx-head">${h}</div>`).join('')}
      ${L.map(x => col(x, 'L')).join('')}
      <div class="lx-col lx-center" data-side="C"><div class="lx-stack">
        <div class="lx-champ" data-col><div class="lx-champ-t">${champ ? '¡Champion!' : 'Champion'}</div><div class="lx-champ-n">${champ ? esc(team(champ.teamId).name) : 'To be decided'}</div>
          <div class="lx-cup">${TROPHY}</div>${champ ? `<div class="lx-crest">${avatar(team(champ.teamId), 64)}<b>${champ.points} pts</b></div>` : ''}</div>
        ${fg ? `<div class="lx-final">${fg.all.slice(0, 4).map((r, i) => plate(r, 'L', fg.played ? r.points : '–', i === 0 && champ)).join('')}${fg.all.length > 4 ? `<a class="lx-more" href="#/leaderboard?stage=${S.stages.length - 1}">All ${fg.all.length} finalists →</a>` : ''}</div>` : `<div class="lx-final"><div class="lx-plate L"><span>${finN} finalists</span><i>–</i></div></div>`}
      </div></div>
      ${R.map(x => col(x, 'R')).join('')}
    </div><svg class="vb-lines lx-lines" aria-hidden="true"></svg></div>
    <div class="lx-foot"><span>${esc(S.settings.organiser || '')}</span><span>★ = where the Wild Cards join · Scroll sideways to follow every round${me ? ' · your team glows gold' : ''}</span></div>
  </div>`;
}
// Elbow lines: each column's boxes → a spine → the next column toward the centre (mirrored on the right).
function drawBracketLines() {
  const svg = document.querySelector('.lx-lines'), grid = document.querySelector('.lx-grid');
  if (!svg || !grid) return;
  const base = grid.getBoundingClientRect();
  const rects = el => [...el.querySelectorAll('[data-col]')].map(b => b.getBoundingClientRect());
  const L = [...grid.querySelectorAll('[data-side=L]')].map(rects), R = [...grid.querySelectorAll('[data-side=R]')].map(rects).reverse();
  const C = rects(grid.querySelector('[data-side=C]')).slice(0, 1);
  svg.setAttribute('width', base.width); svg.setAttribute('height', base.height);
  const X = v => v - base.left, Y = r => r.top + r.height / 2 - base.top;
  let d = '';
  const join = (a, b, dir) => {   // dir 1: left→right, -1: right→left
    if (!a.length || !b.length) return;
    const ax = dir > 0 ? Math.max(...a.map(r => r.right)) : Math.min(...a.map(r => r.left));
    const bx = dir > 0 ? Math.min(...b.map(r => r.left)) : Math.max(...b.map(r => r.right));
    const sx = (X(ax) + X(bx)) / 2, ys = [];
    a.forEach(r => { d += `M${X(dir > 0 ? r.right : r.left)} ${Y(r)}H${sx}`; ys.push(Y(r)); });
    b.forEach(r => { d += `M${sx} ${Y(r)}H${X(dir > 0 ? r.left : r.right)}`; ys.push(Y(r)); });
    d += `M${sx} ${Math.min(...ys)}V${Math.max(...ys)}`;
  };
  for (let i = 0; i < L.length; i++) join(L[i], L[i + 1] || C, 1);
  for (let i = 0; i < R.length; i++) join(R[i], R[i + 1] || C, -1);
  svg.innerHTML = `<path d="${d}"/>`;
}
window.addEventListener('resize', () => requestAnimationFrame(drawBracketLines));
function viewGroups() {
  const st = pickStage();
  if (!st || st.status === 'draft') return `<h1>Groups</h1><p class="muted">Groups are not published yet.</p>${st ? stagePicker('groups') : ''}`;
  return `<h1>Groups</h1><p class="sub">${st.name} · ${st.entering} teams</p>${stagePicker('groups')}
  <div class="grid g4">${units(st).map(g => `<div class="groupcard"><h3>${g.name ? esc(g.name) : 'Group ' + GL(g.label)} <span class="muted small">${g.teamIds.length} teams</span></h3><ol>${g.teamIds.map(id => `<li>${tname(id)}</li>`).join('')}</ol></div>`).join('')}</div>`;
}
function viewSchedule() {
  const st = pickStage();
  if (!st || st.status === 'draft') return `<h1>Schedule</h1><p class="muted">Schedule is not published yet.</p>`;
  const si = S.stages.indexOf(st), show = params().show || 'upcoming';
  const all = st.groups.flatMap(g => g.matches.map(m => ({ st, g, m }))).sort((a, b) => a.m.day - b.m.day || a.m.time.localeCompare(b.m.time) || st.groups.indexOf(a.g) - st.groups.indexOf(b.g));
  const up = all.filter(x => !mDone(x.m) && x.m.resultStatus !== 'skipped'), fin = all.filter(x => mDone(x.m) || x.m.resultStatus === 'skipped');
  const list = show === 'finished' ? fin.slice().reverse() : show === 'all' ? all : up;
  const seg = [['upcoming', 'Upcoming', up.length], ['finished', 'Finished', fin.length], ['all', 'All', all.length]]
    .map(([k, l, n]) => `<a href="#/schedule?stage=${si}&show=${k}" class="${show === k ? 'on' : ''}">${l} · ${n}</a>`).join('');
  const lead = show === 'upcoming' && up.length ? nextStrip(up[0]) : '';
  return `<div class="sch-head"><div><div class="crumb">Matches / <b>${esc(st.name)}</b></div><h1>${show === 'finished' ? 'Finished' : show === 'all' ? 'All' : 'Upcoming'} ${esc(st.name)} matches</h1></div><div class="seg2">${seg}</div></div>
  ${stagePicker('schedule')}${lead}${matchRows(show === 'upcoming' && up.length ? up.slice(1) : list, { noStage: true, empty: show === 'upcoming' ? 'All matches of this stage are played. See Finished.' : 'No finished matches yet.' })}`;
}
// Public: the result of one finished match (opened from Schedule → Check result).
function viewMatchResult(id) {
  const fm = findMatch(id);
  if (!fm || !mDone(fm.m) || !fm.m.results) return `<a class="small" href="#/schedule">← Schedule</a><h1>Match result</h1><p class="muted">This result is not published yet.</p>`;
  const { st, g, m } = fm;
  const res = Object.entries(m.results), win = res.find(([, r]) => r.place === 1);
  const kills = res.reduce((a, [, r]) => a + (r.noShow ? 0 : r.kills || 0), 0), played = res.filter(([, r]) => !r.noShow).length;
  let top = null; res.forEach(([id, r]) => (r.players || []).forEach(p => { if (!top || (p.kills || 0) > top.kills) top = { name: p.name, kills: p.kills || 0, id }; }));
  const most = res.filter(([, r]) => !r.noShow).sort((a, b) => (b[1].kills || 0) - (a[1].kills || 0))[0];
  return `<a class="small" href="#/schedule?stage=${S.stages.indexOf(st)}&show=finished">← Schedule</a>
  <div class="card mh"><div class="mh-top"><div><div class="crumb">${esc(st.name)} / <b>${gName(st, g, 1)}</b></div><h1 style="margin:0">Match ${m.no} · ${esc(m.map)}</h1></div>
    <div style="text-align:right"><div class="mh-time">${esc(m.time)}</div><span class="small muted">${matchDate(st, m)}</span></div></div>
    ${win ? `<div class="mh-win">${avatar(team(win[0]), 72)}<span>Booyah</span><b>${esc(team(win[0])?.name || '?')}</b><span class="small muted" style="letter-spacing:.06em;text-transform:none">${win[1].kills || 0} kills · ${E.matchPoints(1, win[1].kills || 0)} points</span></div>` : ''}
    <div class="mh-stats"><div><b>${played}</b><span>Teams played</span></div><div><b>${kills}</b><span>Total kills</span></div>
      <div><b>${top ? esc(top.name) : most ? esc(team(most[0])?.name || '—') : '—'}</b><span>${top ? 'Top fragger · ' + top.kills : 'Most kills · ' + (most ? most[1].kills : 0)}</span></div>
      <div><b>${played ? (kills / played).toFixed(1) : 0}</b><span>Kills per team</span></div></div></div>
  <h2>Full result</h2><div class="card lb">${resultTable(m, false)}</div>`;
}
// ---------- player eliminations (from screenshot results) ----------
const pname = (teamId, p) => p.sub ? p.name : (team(teamId)?.players[p.slot]?.name || p.name);
// One table per match: each team with its players under it (Pos, Team and the team totals span the team's player rows).
// admin adds the registered UID and how each name was checked.
// A ClashSquad game: each team's rounds and kills, winner first.
function csResultTable(m) {
  const fm = findMatch(m.id), ids = fm ? fm.g.teamIds : Object.keys(m.results || {}), w = E.csGame(m.results || {}, ids).winner;
  return `<div class="tw"><table><thead><tr><th>Team</th><th>Rounds won</th><th>Kills</th><th>Result</th></tr></thead><tbody>${ids.slice().sort((a, b) => (b === w) - (a === w)).map(id => { const r = (m.results || {})[id] || {};
    return `<tr class="${id === w ? 'q' : ''}"><td>${tname(id)}</td><td>${r.rounds ?? '–'}</td><td>${r.kills ?? 0}</td><td><b>${id === w ? 'Won' : 'Lost'}</b></td></tr>`; }).join('')}</tbody></table></div>`;
}
function resultTable(m, admin) {
  { const fm = findMatch(m.id); if (fm && fm.st.kind === 'cs') return csResultTable(m); }
  const order = Object.entries(m.results || {}).sort((a, b) => (a[1].noShow ? 99 : a[1].place) - (b[1].noShow ? 99 : b[1].place));
  const pc = admin ? 4 : 2;
  const body = order.map(([tid, r]) => {
    const pp = r.noShow ? 0 : (E.PLACEMENT_POINTS[r.place - 1] || 0), kills = r.noShow ? 0 : r.kills | 0, ps = r.noShow ? [] : (r.players || []), n = Math.max(ps.length, 1);
    const lead = `<td class="rk" rowspan="${n}">${r.noShow ? '–' : r.place}</td><td rowspan="${n}">${tname(tid)}${r.place === 1 ? ' <span class="badge b-acc">Booyah</span>' : ''}${r.noShow ? ' <span class="badge b-bad">No-show</span>' : ''}</td>`;
    const tot = `<td class="num" rowspan="${n}">${kills}</td><td class="num" rowspan="${n}">${pp}</td><td class="num pts" rowspan="${n}"><b>${pp + kills * E.POINTS_PER_KILL}</b></td>`;
    if (!ps.length) return `<tbody class="res-grp"><tr class="${r.place === 1 ? 'q' : ''}">${lead}<td colspan="${pc}" class="muted small">${r.noShow ? 'Did not play' : '<span title="Player eliminations not recorded (entered by hand)">Not recorded</span>'}</td>${tot}</tr></tbody>`;
    return `<tbody class="res-grp">${ps.map((p, j) => { const rp = !p.sub && team(tid)?.players[p.slot];
      return `<tr class="${r.place === 1 ? 'q' : ''}">${j ? '' : lead}<td>${esc(pname(tid, p))}${p.sub ? ' <span class="badge b-warn">Substitute</span>' : ''}</td>${admin ? `<td class="small muted">${p.sub ? 'Not registered' : esc(rp?.uid || '—')}</td>` : ''}<td class="num"><b>${p.kills}</b></td>${admin ? `<td>${p.verified ? `<span class="badge b-warn" title="OCR read: ${esc(p.ocr || '')}">Admin verified</span>` : `<span class="badge b-ok">OCR ${Math.round((p.conf || 0) * 100)}%</span>`}</td>` : ''}${j ? '' : tot}</tr>`; }).join('')}</tbody>`;
  }).join('');
  return `<div class="tw"><table class="res-table"><thead><tr><th>Pos</th><th>Team</th><th>In Game Name</th>${admin ? '<th>UID</th>' : ''}<th>Elims</th>${admin ? '<th>Check</th>' : ''}<th>Team kills</th><th>Pos pts</th><th>Total</th></tr></thead>${body}</table></div>`;
}
function playerBoard(st) {
  const done = st.groups.flatMap(g => g.matches.filter(m => m.resultStatus === 'approved' && m.results));
  const rows = E.playerStandings(done.map(m => m.results));
  if (!rows.length) return `<div class="card"><p class="muted">No player eliminations yet. They appear here once results are published from screenshots.</p></div>`;
  return `<div class="card lb"><div class="tw"><table><thead><tr><th>#</th><th>In Game Name</th><th>Team</th><th>Matches</th><th>Best</th><th>Elims</th></tr></thead><tbody>
    ${rows.slice(0, 200).map(r => `<tr class="${r.rank <= 3 ? 'q' : ''}"><td class="rk">${r.rank}</td><td>${esc(r.sub ? r.name : (team(r.teamId)?.players[r.slot]?.name || r.name))}${r.sub ? ' <span class="badge b-warn">Sub</span>' : ''}</td><td>${tname(r.teamId)}</td><td>${r.matches}</td><td>${r.best}</td><td><b>${r.kills}</b></td></tr>`).join('')}
  </tbody></table></div>${rows.length > 200 ? `<p class="small muted">Top 200 of ${rows.length} players.</p>` : ''}</div>`;
}
function dashResults() {
  const all = S.stages.flatMap(st => st.groups.flatMap(g => g.matches.filter(m => m.resultStatus === 'approved' && m.results).map(m => ({ st, g, m }))));
  if (!all.length) return `<div class="card dash-results"><div class="row between"><h3>Match results</h3><a class="btn small" href="#/admin/ocr">Upload screenshots</a></div><p class="muted small">No published results yet.</p></div>`;
  const pr = params();
  const sel = all.find(x => x.m.id === pr.mr) || [...all].reverse().find(x => Object.values(x.m.results).some(r => r.players)) || all[all.length - 1];
  const { st, g, m } = sel, label = x => `${x.st.name} · ${gName(x.st, x.g, 1)} · M${x.m.no}${x.m.source === 'ocr' ? ' · screenshots' : ''}`;
  const order = Object.entries(m.results).sort((a, b) => (a[1].noShow ? 99 : a[1].place) - (b[1].noShow ? 99 : b[1].place));
  const players = order.flatMap(([tid, r]) => (r.players || []).map(p => ({ tid, p })));
  const kills = order.reduce((a, [, r]) => a + (r.noShow ? 0 : r.kills | 0), 0);
  const top = players.slice().sort((a, b) => b.p.kills - a.p.kills)[0];
  const boo = order.find(([, r]) => r.place === 1);
  const opts = all.slice().reverse().slice(0, 300).map(x => `<option value="${x.m.id}" ${x === sel ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
  return `<div class="card dash-results"><div class="row between"><h3>Match results</h3><div class="row"><select data-act="dashMatch" aria-label="Match">${opts}</select><a class="btn small" href="#/admin/ocr">Upload screenshots</a></div></div>
    <div class="kgrid mini"><div class="kcard"><span>Booyah</span><b class="sm">${boo ? tname(boo[0]) : '—'}</b></div><div class="kcard"><span>Teams</span><b>${order.filter(([, r]) => !r.noShow).length}<small>/${order.length}</small></b></div>
      <div class="kcard"><span>Total elims</span><b>${kills}</b></div><div class="kcard"><span>Top fragger</span><b class="sm">${top ? esc(pname(top.tid, top.p)) + ' · ' + top.p.kills : '—'}</b></div></div>
    ${resultTable(m, true)}
    <div class="row between small muted" style="margin-top:8px"><span>${esc(m.map)} · ${matchDate(st, m)}, ${m.time}</span><a href="#/match/${encodeURIComponent(m.id)}">Public match page →</a></div></div>`;
}
function matchBadge(m) {
  if (m.resultStatus === 'approved') return '<span class="badge b-ok">Result published</span>';
  if (m.resultStatus === 'submitted') return '<span class="badge b-warn">Result checking</span>';
  const map = { skipped: ['', 'Not needed'], scheduled: ['', 'Scheduled'], checkin: ['b-acc', 'Check-in open'], room: ['b-acc', 'Room released'], live: ['b-bad', 'LIVE'], completed: ['b-warn', 'Completed'] };
  const [c, l] = map[m.status] || ['', m.status];
  return `<span class="badge ${c}">${l}</span>`;
}
// Leaderboard tables. Click a team to see its points match by match (position, position points, kills, total).
let lbOpen = new Set();
const BOOYAH = '<img class="boo-ic" src="booyah.png" alt="Booyahs" title="Booyahs">';
function matchBreakdown(g, teamId, cols) {
  const bst = S.stages.find(x => x.groups.includes(g) || (x.pools && x.pools.includes(g)));
  const done = (bst ? lobbiesOf(bst, g).filter(x => x.teamIds.includes(teamId)).flatMap(x => x.matches) : g.matches).filter(m => m.resultStatus === 'approved' && m.results);
  if (bst && bst.kind === 'cs') return `<tr class="lb-detail"><td colspan="${cols}">${done.length ? `<table class="mini"><thead><tr><th>Game</th><th>Rounds</th><th>Kills</th><th>Result</th></tr></thead><tbody>${done.map(m => { const r = m.results[teamId] || {}, w = E.csGame(m.results, g.teamIds).winner;
    return `<tr${w === teamId ? ' class="boo"' : ''}><td>Game ${m.no}</td><td>${r.rounds ?? 0}–${(m.results[g.teamIds.find(x => x !== teamId)] || {}).rounds ?? 0}</td><td>${r.kills ?? 0}</td><td><b>${w === teamId ? 'Won' : 'Lost'}</b></td></tr>`; }).join('')}</tbody></table>` : '<span class="muted small">No games played yet.</span>'}</td></tr>`;
  if (!done.length) return `<tr class="lb-detail"><td colspan="${cols}"><span class="muted small">No approved matches yet.</span></td></tr>`;
  return `<tr class="lb-detail"><td colspan="${cols}"><table class="mini"><thead><tr><th>Match</th><th>Map</th><th>Position</th><th>Pos pts</th><th>Kills</th><th>Total</th></tr></thead><tbody>
    ${done.map(m => { const r = m.results[teamId]; if (!r) return `<tr><td>M${m.no}</td><td>${esc(m.map)}</td><td colspan="4" class="muted">Not in this match</td></tr>`;
      if (r.noShow) return `<tr><td>M${m.no}</td><td>${esc(m.map)}</td><td class="ns">No-show</td><td>0</td><td>0</td><td><b>0</b></td></tr>`;
      const pp = E.PLACEMENT_POINTS[r.place - 1] || 0;
      return `<tr${r.place === 1 ? ' class="boo"' : ''}><td>M${m.no}</td><td>${esc(m.map)}</td><td>#${r.place}${r.place === 1 ? ' · Booyah' : ''}</td><td>${pp}</td><td>${r.kills}</td><td><b>${pp + r.kills * E.POINTS_PER_KILL}</b></td></tr>`; }).join('')}
  </tbody></table></td></tr>`;
}
function lbRow(stage, g, r, rank, cls, withGroup) {
  const key = S.stages.indexOf(stage) + '|' + r.teamId, open = lbOpen.has(key), cols = withGroup ? 7 : 6;
  return `<tr class="lb-row ${cls}${open ? ' open' : ''}${fxClass(r.teamId)}" data-act="lbOpen" data-k="${key}" title="Show points for each match"><td class="rk">${rank}</td><td><span class="lb-caret">${open ? '▾' : '▸'}</span> ${tnameFx(r.teamId)}</td>${withGroup ? `<td>${esc(GL(g.label))}</td>` : ''}<td>${r.booyahs}</td><td>${r.placePts}</td><td>${r.kills}</td><td class="pts"><b>${r.points}</b></td></tr>
    ${open ? matchBreakdown(g, r.teamId, cols) : ''}`;
}
function standingsTable(stage, g) {
  const rows = rowsOf(g), ms = lobbiesOf(stage, g).flatMap(x => x.matches);
  const done = ms.filter(m => m.resultStatus === 'approved').length, waiting = ms.filter(m => m.resultStatus === 'submitted').length;
  return `<div class="card lb"><div class="row between"><h3>${gName(stage, g)}</h3><span class="muted small">${done}/${ms.length} ${stage.kind === 'cs' ? 'games' : 'matches'}${waiting ? ` · ${waiting} result${waiting > 1 ? 's' : ''} being checked` : ''}</span></div>
  <div class="tw"><table><thead><tr><th>#</th><th>Team</th><th title="Booyahs">${BOOYAH}</th><th>Pos pts</th><th>Kills</th><th>Total</th></tr></thead><tbody>
  ${rows.map(r => lbRow(stage, g, r, r.rank, `${!stage.final && r.rank <= stage.topN ? 'q' : ''}${stage.final && r.rank <= 3 && stage.status === 'done' ? ' podium p' + r.rank : ''}`, false)).join('')}
  </tbody></table></div></div>`;
}
// Every team in the stage, ranked together (points, then tie-breakers).
function overallRows(st) {
  return units(st).flatMap(g => rowsOf(g).map(r => ({ ...r, group: g.label, g })))
    .sort((a, b) => b.points - a.points || b.booyahs - a.booyahs || b.placePts - a.placePts || b.kills - a.kills);
}
function viewLeaderboard() {
  const st = pickStage();
  if (!st || st.status === 'draft') return `<h1>Leaderboard</h1><p class="muted">No published stage yet.</p>`;
  let champ = '';
  if (st.final && st.status === 'done') { const r = finalRows(st);
    const sub = st.kind === 'cs' ? `won the final ${r[0].wins}–${r[1] ? r[1].wins : 0}${r[1] ? ' · 2nd ' + esc(team(r[1].teamId).name) : ''}` : `${r[0].points} points${r[1] ? ' · 2nd ' + esc(team(r[1].teamId).name) : ''}${r[2] ? ' · 3rd ' + esc(team(r[2].teamId).name) : ''}`;
    champ = `<div class="champion"><span class="muted">🏆 Champion</span><b>${esc(team(r[0].teamId).name)}</b><span>${sub}</span></div><br>`; }
  const view = params().view || 'groups';
  const q = `stage=${S.stages.indexOf(st)}`;
  const toggle = `<div class="seg"><a href="#/leaderboard?${q}&view=groups" class="${view === 'groups' ? 'on' : ''}">${units(st).length > 1 ? 'By group' : 'Teams'}</a>${units(st).length > 1 ? `<a href="#/leaderboard?${q}&view=overall" class="${view === 'overall' ? 'on' : ''}">Overall</a>` : ''}<a href="#/leaderboard?${q}&view=players" class="${view === 'players' ? 'on' : ''}">Players</a></div>`;
  const waiting = st.groups.reduce((a, g) => a + g.matches.filter(m => m.resultStatus === 'submitted').length, 0);
  const overall = () => `<div class="card lb"><div class="tw"><table><thead><tr><th>#</th><th>Team</th><th>Group</th><th title="Booyahs">${BOOYAH}</th><th>Pos pts</th><th>Kills</th><th>Total</th></tr></thead><tbody>
    ${overallRows(st).map((r, i) => lbRow(st, r.g, r, i + 1, '', true)).join('')}</tbody></table></div></div>`;
  return `<div class="row between"><div><h1>Leaderboard</h1><p class="sub">${st.name}${st.topN ? ' · highlighted = qualifies' : ' · both final days combined'} · click a team for points per match</p></div>${toggle}</div>${stagePicker('leaderboard')}${champ}
  ${st.final && rushOn() ? (() => { const rs = rushState(st.groups[0]); return `<div class="notice" style="margin-bottom:12px"><b>Champion Rush · target ${rs.target} points.</b> ${rs.champion ? esc(team(rs.champion)?.name || '') + ' won a Booyah on match point in Match ' + rs.wonIn + ' and is the champion.' : rs.matchPoint.length ? 'On match point: ' + rs.matchPoint.map(id => esc(team(id)?.name || '')).join(', ') + '. The first of them to win a Booyah is the champion.' : 'No team has reached the target yet.'}</div>`; })() : ''}
  ${waiting ? `<div class="notice" style="margin-bottom:12px">${waiting} match result${waiting > 1 ? 's are' : ' is'} being checked by the admin. ${waiting > 1 ? 'They count' : 'It counts'} once approved.${session.role === 'admin' ? ' <a href="#/admin/results">Approve now →</a>' : ''}</div>` : ''}
  ${view === 'players' ? playerBoard(st) : view === 'overall' ? overall() : `<div class="grid">${units(st).map(g => standingsTable(st, g)).join('')}</div>`}`;
}
function planLine(p) {
  return `<div class="flowline">${p.map(s => `<span class="${s.final ? 'final' : s.wcJoin ? 'wc' : ''}">${s.final ? '🏆 Grand Final · ' + s.entering + ' teams' + (s.sizes.length > 1 ? ' (' + s.sizes.length + ' groups)' : '') + ' · MT ' + s.matches : `${s.name}: ${s.entering}${s.wcJoin ? ' (incl. ' + s.wcJoin + ' WC)' : ''} → ${s.sizes.length} groups · MT ${s.matches} → ${qualText(s.topN, s.extra)} → ${s.advancing}`}</span>`).join('<span style="border:0;background:none">→</span>')}</div>`;
}
function viewBracket() {
  const p = plan(), wcAt = p.find(s => s.wcJoin);
  return `<h1>Stages</h1><p class="sub">Set by the organiser: ${pathText()} teams. Every group has exactly 12 teams; each group's top teams go through until the next stage is full${wcAt ? `, and ${wcAt.wcJoin} Wild Cards join ${wcAt.name}` : ''}. The Grand Final always has 12.</p>
  ${planLine(p)}
  <div class="tw" style="margin-top:16px"><table><thead><tr><th>Stage</th><th>Teams</th><th>Groups</th><th>Group sizes</th><th>Qualify</th><th>Next</th><th>Status</th></tr></thead><tbody>
  ${p.map((s, i) => `<tr><td>${s.name}</td><td>${s.entering}${s.wcJoin ? ' <span class="badge b-wc">+' + s.wcJoin + ' WC</span>' : ''}</td><td>${s.sizes.length}</td><td>${Math.min(...s.sizes)}–${Math.max(...s.sizes)}</td><td>${s.final ? 'Final ranking' : qualText(s.topN, s.extra) + ' / group'}</td><td>${s.final ? '🏆' : s.advancing}</td><td>${S.stages[i] ? '<span class="badge ' + (S.stages[i].status === 'done' ? 'b-ok' : 'b-acc') + '">' + S.stages[i].status + '</span>' : '<span class="badge">planned</span>'}</td></tr>`).join('')}
  </tbody></table></div>`;
}
function viewInfo() {
  const pts = E.PLACEMENT_POINTS;
  return `<div class="grid g2">
  <div class="card glass"><div class="eyebrow">Scoring</div><h2 style="margin:4px 0 12px">Points per match</h2>
    <div class="ptsgrid">${pts.map((p, i) => `<div class="${i === 0 ? 'boo' : ''}"><span>#${i + 1}</span><b>${p}</b></div>`).join('')}<div class="kill"><span>Each kill</span><b>+1</b></div></div>
    <p class="small muted">Example: 2nd place with 7 kills = 9 + 7 = <b style="color:var(--ink)">16 points</b>.</p>
    <h3 style="margin-top:14px">Equal points?</h3><p class="small muted">More Booyahs, then more position points, then more kills, then the better position in the last match.</p></div>
  <div class="grid">
    <div class="card glass"><div class="eyebrow">Match day</div><ul class="ticks">${(S.settings.rulesMatch?.length ? S.settings.rulesMatch : RULES_MATCH).map(x => '<li>' + esc(x) + '</li>').join('')}</ul></div>
    <div class="card glass"><div class="eyebrow">Fair play</div><ul class="ticks">${(S.settings.rulesFair?.length ? S.settings.rulesFair : RULES_FAIR).map(x => '<li>' + esc(x) + '</li>').join('')}</ul></div>
    ${rushOn() ? `<div class="card glass"><div class="eyebrow">Grand Final · Champion Rush</div><p class="small muted" style="margin:8px 0 0">A team that reaches <b style="color:var(--ink)">${rushTarget()} points</b> is on match point. The first team on match point to win a Booyah is the champion. If nobody does by the last match, the team with the most points wins.</p></div>` : ''}
  </div></div>`;
}

// ---------- staff ----------
let staffErr = '', staffPwErr = '', staffForgotMsg = '';
// Opened from a staff password-reset email: choose a new password (online only).
function viewStaffNewPassword() {
  return `<div class="card glass" style="max-width:440px;margin:auto"><h1>Set a new staff password</h1>
    <p class="sub">You opened a password reset link. Choose a new password for your staff login. After saving, every other device is signed out.</p>
    ${staffPwErr ? `<div class="errors">${esc(staffPwErr)}</div>` : ''}
    <form data-form="staffpw" autocomplete="off">
      <label>New password</label><input name="pw" type="password" minlength="8" maxlength="72" required autocomplete="new-password">
      <label>Type it again</label><input name="pw2" type="password" minlength="8" maxlength="72" required autocomplete="new-password">
      <p class="small muted">At least 8 characters. Don't reuse a team, Gmail or Brevo password.</p>
      <div class="row" style="margin-top:10px"><button class="btn">Save password</button></div>
    </form></div>`;
}
function viewStaff() {
  if (Cloud.on) return `<div class="card" style="max-width:420px;margin:auto"><h1>Staff login</h1>
    ${Cloud.role ? `<p>Signed in as <b>${Cloud.role === 'admin' ? 'Admin' : 'Room creator'}</b>.</p><div class="row"><a class="btn" href="#/${Cloud.role === 'admin' ? 'admin' : 'room'}">Open dashboard</a><button class="btn ghost" data-act="signout">Sign out</button></div>` : `
    ${staffErr ? `<div class="errors">${esc(staffErr)}</div>` : ''}
    <form data-form="stafflogin"><label>Email</label><input name="email" type="email" required autocomplete="username"><label>Password</label><input name="password" type="password" required autocomplete="current-password">
    <div class="row" style="margin-top:12px"><button class="btn">Sign in</button></div></form>
    <details style="margin-top:14px"${staffForgotMsg ? ' open' : ''}><summary class="small">Forgot password?</summary>
      <form data-form="staffforgot" style="margin-top:8px"><label>Staff email</label><input name="email" type="email" required autocomplete="username">
        <div class="row" style="margin-top:10px"><button class="btn ghost small">Email me a reset link</button></div></form>
      ${staffForgotMsg ? `<p class="small" style="margin-top:8px">${esc(staffForgotMsg)}</p>` : ''}</details>`}</div>`;
  return `<div class="card" style="max-width:460px;margin:auto"><h1>Staff</h1><p class="sub">Prototype: pick a role. The real version uses a staff login.</p>
  <div class="row"><button class="btn" data-act="role" data-r="admin">Enter as Admin</button><button class="btn ghost" data-act="role" data-r="room">Enter as Room creator</button></div>
  ${session.role ? `<p class="small muted" style="margin-top:12px">Signed in as ${session.role}. <a href="#" data-act="role" data-r="">Sign out</a></p>` : ''}</div>`;
}
function adminTabs() { return ''; }  // navigation lives in the admin sidebar (adminShell)
const ICONS = {
  admin: 'M3 13h8V3H3zm10 8h8V11h-8zM3 21h8v-6H3zm10-18v6h8V3z',
  'admin/teams': 'M16 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3zm0 2c-2.7 0-8 1.3-8 4v3h8v-3c0-1.1.4-2.1 1.2-3A11 11 0 0 0 8 13zm8 0c-2.7 0-8 1.3-8 4v3h16v-3c0-2.7-5.3-4-8-4z',
  'admin/wildcards': 'M12 2l2.9 6.9L22 9.3l-5.5 4.7L18.2 21 12 17.3 5.8 21l1.7-7L2 9.3l7.1-.4z',
  'admin/stages': 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 3h6v3h-6z',
  room: 'M4 6h16v10H4zm-2 12h20v2H2z',
  'admin/results': 'M5 3h14v18l-7-3-7 3zm3 5h8v2H8zm0 4h6v2H8z',
  'admin/ocr': 'M4 5h3l2-2h6l2 2h3v14H4zm8 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  'admin/whatsapp': 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .3-3.4-.7a11.6 11.6 0 0 1-4.5-4c-.3-.5-1.1-1.5-1.1-2.8s.7-2 1-2.3a1 1 0 0 1 .7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6a8.6 8.6 0 0 0 1.6 2 7.9 7.9 0 0 0 2.3 1.4c.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3a2.4 2.4 0 0 1-.2 1.6z',
  'admin/complaints': 'M12 2 1 21h22zm1 15h-2v-2h2zm0-4h-2V9h2z',
  'admin/settings': 'M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.3 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.3-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5z',
  'admin/log': 'M13 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7zm-1 5v5l4 2.5.8-1.3-3.3-2V8z',
  'admin/ads': 'M3 10v4h3l5 4V6l-5 4zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z'
};
// ---------- ads (Admin → Ads): an image or video with a message, shown on the landing page ----------
// S.settings.ads = [{ id, kind: 'image' | 'video', src, message, link, active, createdAt }]. Images are resized and kept as
// data URLs (like the logo). Videos: online they go to the Supabase Storage bucket "ads" (supabase/ads.sql); in the
// offline demo a short video (up to 4 MB) is kept in the browser.
const AD_MAX = 6, AD_MSG = 160, AD_VIDEO_MB = 25, AD_VIDEO_LOCAL_MB = 4;
let adDraft = null, adErr = '';
const adsList = () => Array.isArray(S.settings.ads) ? S.settings.ads : [];
// Only our own uploads may be shown: resized images, small local videos, or files in this project's "ads" bucket.
function adSrcOk(a) {
  if (!a || typeof a.src !== 'string') return false;
  if (a.kind === 'image') return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a.src);
  if (a.kind === 'video') { const base = ((window.SQUAD_CONFIG || {}).supabaseUrl || '').replace(/\/$/, '');
    return /^data:video\/(mp4|webm);base64,[A-Za-z0-9+/=]+$/.test(a.src) || (!!base && a.src.startsWith(base + '/storage/v1/object/public/ads/') && !/["'<>\s]/.test(a.src)); }
  return false;
}
const adLinkOk = l => /^https:\/\/[^\s"'<>]+$/.test(l || '');
function adMedia(a, cls) {
  return a.kind === 'video' ? `<video class="${cls}" src="${esc(a.src)}" muted autoplay loop playsinline preload="metadata" aria-label="Ad video"></video>` : `<img class="${cls}" src="${esc(a.src)}" alt="${esc(a.message || 'Ad')}">`;
}
// Landing page banner: active ads, one at a time (they rotate every 7 seconds when there are several).
function adsBanner() {
  const ads = adsList().filter(a => a.active && adSrcOk(a)); if (!ads.length) return '';
  return `<section class="ads" aria-label="Announcements" data-n="${ads.length}"><span class="ov-ad-tag">Ad</span>${ads.map((a, i) => `<div class="ad-slide${i ? '' : ' on'}">${adMedia(a, 'ad-media')}
    ${a.message || adLinkOk(a.link) ? `<div class="ad-cap">${a.message ? `<p>${esc(a.message)}</p>` : ''}${adLinkOk(a.link) ? `<a class="btn small" href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">Learn more</a>` : ''}</div>` : ''}</div>`).join('')}
    ${ads.length > 1 ? `<div class="ad-dots">${ads.map((_, i) => `<button type="button" class="${i ? '' : 'on'}" data-act="adDot" data-i="${i}" aria-label="Show ad ${i + 1}"></button>`).join('')}</div>` : ''}</section>`;
}
function adShow(box, i) { box.querySelectorAll('.ad-slide').forEach((x, k) => x.classList.toggle('on', k === i)); box.querySelectorAll('.ad-dots button').forEach((x, k) => x.classList.toggle('on', k === i)); }
setInterval(() => { const box = document.querySelector('.ads'); if (!box || box.matches(':hover')) return; const n = Number(box.dataset.n) || 1; if (n < 2) return;
  const cur = [...box.querySelectorAll('.ad-slide')].findIndex(x => x.classList.contains('on')); adShow(box, (cur + 1) % n); }, 7000);
function viewAds() {
  const ads = adsList(), full = ads.length >= AD_MAX;
  const row = (a, i) => `<div class="ad-row${a.active ? '' : ' off'}">${adSrcOk(a) ? adMedia(a, 'ad-thumb') : '<span class="ad-thumb bad">File not allowed</span>'}
    <div class="ad-info"><b>${a.kind === 'video' ? 'Video' : 'Image'}</b> <span class="badge ${a.active ? 'b-ok' : ''}">${a.active ? 'Showing' : 'Hidden'}</span><p>${a.message ? esc(a.message) : '<span class="muted">No message</span>'}</p>${adLinkOk(a.link) ? `<a class="small" href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">${esc(a.link)}</a>` : ''}</div>
    <div class="ad-acts"><button class="btn ghost small" data-act="adToggle" data-i="${i}">${a.active ? 'Hide' : 'Show'}</button>
      <button class="btn ghost small" data-act="adMove" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn ghost small" data-act="adMove" data-i="${i}" data-d="1" ${i < ads.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
      <button class="btn ghost small" data-act="adDel" data-i="${i}">Delete</button></div></div>`;
  return `<h1>Ads &amp; sponsors</h1><h2 class="sp-h">Ads</h2><p class="sub">Images or videos with a message, shown at the top of the landing page. Up to ${AD_MAX} ads; when there are several they take turns.</p>
  <div class="grid g2"><div class="card"><h3>New ad</h3>
    <form data-form="ad">
      <label>Image or video *</label><input type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" data-act="adFile" ${full ? 'disabled' : ''}>
      <p class="small muted" style="margin:4px 0 0">Image: PNG, JPG or WEBP (resized to 1280 pixels wide). Video: MP4 or WEBM, up to ${Cloud.on ? AD_VIDEO_MB + ' MB' : AD_VIDEO_LOCAL_MB + ' MB in this offline demo'}; it plays muted on a loop.</p>
      ${adDraft ? `<div class="ad-preview">${adMedia({ kind: adDraft.kind, src: adDraft.src }, 'ad-thumb')}<span class="small muted">${esc(adDraft.name)}</span></div>` : ''}
      <label>Message</label><textarea name="message" rows="3" maxlength="${AD_MSG}" placeholder="e.g. Season 2 registrations open on 1 Jan — ₹1,00,000 prize pool!"></textarea>
      <label>Button link (optional)</label><input name="link" type="url" placeholder="https://…" pattern="https://.*">
      <label class="check"><input type="checkbox" name="active" checked> Show on the landing page now</label>
      ${adErr ? `<div class="errors">${esc(adErr)}</div>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn" ${full || !adDraft ? 'disabled' : ''}>Add ad</button>${full ? `<span class="small muted">${AD_MAX} ads is the limit. Delete one first.</span>` : ''}</div>
    </form></div>
    <div class="card"><h3>Ads · ${ads.length}</h3>${ads.length ? ads.map(row).join('') : '<p class="muted">No ads yet. The landing page shows none until you add one.</p>'}</div></div>
  ${sponsorsCard()}`;
}
// Read the chosen file: images are resized in the browser; videos are kept as they are (checked for type and size).
function readAdFile(file) {
  adErr = '';
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1280 / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); adDraft = { kind: 'image', src: c.toDataURL('image/jpeg', 0.85), name: file.name }; render(); };
    img.onerror = () => { URL.revokeObjectURL(url); adErr = 'Could not read that image.'; render(); }; img.src = url; return;
  }
  if (/^video\/(mp4|webm)$/.test(file.type)) {
    const limit = Cloud.on ? AD_VIDEO_MB : AD_VIDEO_LOCAL_MB;
    if (file.size > limit * 1024 * 1024) { adErr = `The video is ${(file.size / 1048576).toFixed(1)} MB. Use one under ${limit} MB.`; adDraft = null; render(); return; }
    if (Cloud.on) { adDraft = { kind: 'video', src: URL.createObjectURL(file), name: file.name, file }; render(); return; }
    const rd = new FileReader(); rd.onload = () => { adDraft = { kind: 'video', src: String(rd.result), name: file.name }; render(); }; rd.onerror = () => { adErr = 'Could not read that video.'; render(); }; rd.readAsDataURL(file); return;
  }
  adErr = 'Use a PNG, JPG or WEBP image, or an MP4 or WEBM video.'; adDraft = null; render();
}
async function addAd(form) {
  const fd = new FormData(form), message = String(fd.get('message') || '').trim().slice(0, AD_MSG), link = String(fd.get('link') || '').trim();
  adErr = '';
  if (!adDraft) adErr = 'Choose an image or video first.'; else if (link && !adLinkOk(link)) adErr = 'The link must start with https://'; else if (adsList().length >= AD_MAX) adErr = `${AD_MAX} ads is the limit.`;
  if (adErr) { render(); return; }
  let src = adDraft.src;
  if (adDraft.file) { try { toast('Uploading video…'); src = await Cloud.uploadAd(adDraft.file); } catch (err) { adErr = err.message; render(); return; } URL.revokeObjectURL(adDraft.src); }
  const ad = { id: 'ad' + Date.now().toString(36), kind: adDraft.kind, src, message, link: link || '', active: !!fd.get('active'), createdAt: new Date().toISOString() };
  if (!adSrcOk(ad)) { adErr = 'That file can’t be shown.'; render(); return; }
  S.settings.ads = [...adsList(), ad]; adDraft = null;
  log('Ad added', (ad.kind === 'video' ? 'Video' : 'Image') + (message ? ': ' + message.slice(0, 60) : '')); save(); toast('Ad added'); render();
}
// ---------- sponsors (Admin → Ads & sponsors): name + logo (+ optional link), shown in "Organiser & sponsors" on the Overview ----------
// S.settings.sponsors = [{ id, name, logo, link, active, createdAt }]. The logo is resized in the browser (fits 320 × 320) and kept as a
// data URL, like the ad images, so no storage bucket or SQL is needed. ui.js draws them on the Overview.
const SP_MAX = 6, SP_NAME = 40;
let spDraft = null, spErr = '';
const sponsorsList = () => Array.isArray(S.settings.sponsors) ? S.settings.sponsors : [];
const spLogoOk = s => typeof s === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
function sponsorsCard() {
  const sp = sponsorsList(), full = sp.length >= SP_MAX;
  const row = (s, i) => `<div class="sp-row${s.active ? '' : ' off'}">${spLogoOk(s.logo) ? `<img class="sp-thumb" src="${esc(s.logo)}" alt="">` : '<span class="sp-thumb bad">No logo</span>'}
    <div class="ad-info"><b>${esc(s.name)}</b> <span class="badge ${s.active ? 'b-ok' : ''}">${s.active ? 'Showing' : 'Hidden'}</span>${adLinkOk(s.link) ? `<br><a class="small" href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">${esc(s.link)}</a>` : ''}</div>
    <div class="ad-acts"><button class="btn ghost small" data-act="spToggle" data-i="${i}">${s.active ? 'Hide' : 'Show'}</button>
      <button class="btn ghost small" data-act="spMove" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn ghost small" data-act="spMove" data-i="${i}" data-d="1" ${i < sp.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
      <button class="btn ghost small" data-act="spDel" data-i="${i}">Delete</button></div></div>`;
  return `<h2 class="sp-h">Sponsors</h2><p class="sub">Shown under “Organiser &amp; sponsors” on the Overview page, in this order. Up to ${SP_MAX} sponsors.</p>
  <div class="grid g2"><div class="card"><h3>New sponsor</h3>
    <form data-form="sponsor">
      <label>Sponsor name *</label><input name="name" maxlength="${SP_NAME}" required placeholder="e.g. Red Bull India" ${full ? 'disabled' : ''}>
      <label>Logo *</label><input type="file" accept="image/png,image/jpeg,image/webp" data-act="spFile" ${full ? 'disabled' : ''}>
      <p class="small muted" style="margin:4px 0 0">PNG, JPG or WEBP. A PNG with a see-through background looks best. It is resized to fit 320 × 320 pixels.</p>
      ${spDraft ? `<div class="ad-preview"><img class="sp-thumb" src="${esc(spDraft.logo)}" alt=""><span class="small muted">${esc(spDraft.name)}</span></div>` : ''}
      <label>Website link (optional)</label><input name="link" type="url" placeholder="https://…" pattern="https://.*" ${full ? 'disabled' : ''}>
      <label class="check"><input type="checkbox" name="active" checked> Show on the Overview page now</label>
      ${spErr ? `<div class="errors">${esc(spErr)}</div>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn" ${full || !spDraft ? 'disabled' : ''}>Add sponsor</button>${full ? `<span class="small muted">${SP_MAX} sponsors is the limit. Delete one first.</span>` : ''}</div>
    </form></div>
    <div class="card"><h3>Sponsors · ${sp.length}</h3>${sp.length ? sp.map(row).join('') : '<p class="muted">No sponsors yet. The Overview shows empty “Sponsor slot” boxes until you add one.</p>'}</div></div>`;
}
function readSpFile(file) {
  spErr = '';
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { spErr = 'Use a PNG, JPG or WEBP image.'; spDraft = null; render(); return; }
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { const k = Math.min(1, 320 / img.width, 320 / img.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    let logo = c.toDataURL('image/webp', 0.9); if (!logo.startsWith('data:image/webp')) logo = c.toDataURL('image/png');   // keeps a see-through background
    spDraft = { logo, name: file.name }; render(); };
  img.onerror = () => { URL.revokeObjectURL(url); spErr = 'Could not read that image.'; spDraft = null; render(); }; img.src = url;
}
function addSponsor(form) {
  const fd = new FormData(form), name = nfc(String(fd.get('name') || '').trim()).slice(0, SP_NAME), link = String(fd.get('link') || '').trim();
  spErr = '';
  if (!name) spErr = 'Give the sponsor a name.'; else if (!spDraft) spErr = 'Choose a logo first.'; else if (link && !adLinkOk(link)) spErr = 'The link must start with https://';
  else if (sponsorsList().length >= SP_MAX) spErr = `${SP_MAX} sponsors is the limit.`;
  else if (!spLogoOk(spDraft.logo)) spErr = 'That logo can’t be shown.';
  if (spErr) { render(); return; }
  const sp = { id: 'sp' + Date.now().toString(36), name, logo: spDraft.logo, link: link || '', active: !!fd.get('active'), createdAt: new Date().toISOString() };
  S.settings.sponsors = [...sponsorsList(), sp]; spDraft = null;
  log('Sponsor added', name); save(); toast('Sponsor added'); render();
}
function adminCounts() {
  const matches = S.stages.flatMap(s => s.groups.flatMap(g => g.matches));
  return { pending: slotTeams().filter(t => t.status === 'pending').length, results: matches.filter(m => m.resultStatus === 'submitted').length,
    complaints: S.complaints.filter(c => c.status === 'open').length, wa: S.notifications.filter(n => n.status === 'queued').length,
    waFail: S.notifications.filter(n => n.status === 'failed').length, subs: (S.subRequests || []).filter(r => r.status === 'open').length };
}
function adminShell(route, body) {
  const c = adminCounts();
  const nav = [['Manage', [['admin', 'Dashboard'], ['admin/teams', 'Teams', c.pending + c.subs], ...(wcOn() || S.teams.some(t => t.entry === 'WC') ? [['admin/wildcards', 'Wild Cards']] : []), ['admin/stages', 'Stages & groups']]],
    ['Match day', [['room', 'Room panel'], ['admin/results', 'Results', c.results], ['admin/ocr', 'Upload screenshots'], ['admin/whatsapp', 'WhatsApp', c.wa], ['admin/complaints', 'Complaints', c.complaints]]],
    ['System', [['admin/ads', 'Ads & sponsors'], ['admin/settings', 'Settings'], ['admin/log', 'Activity log']]]];
  const [label, cls] = tourStatus();
  return `<div class="admin">
    <aside class="side">
      <div class="side-brand">${tlogo('logo')}<div><b>${esc(S.settings.name)}</b><span class="badge ${cls}">${esc(label)}</span></div></div>
      ${nav.map(([h, items]) => `<div class="side-h">${h}</div>${items.map(([r, l, n]) => `<a href="#/${r}" class="${route === r ? 'on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[r]}"/></svg><span>${l}</span>${n ? `<em>${n > 999 ? '999+' : n}</em>` : ''}</a>`).join('')}`).join('')}
      <div class="side-foot"><a href="#/overview">View public site ↗</a><span class="muted small">Signed in as admin</span></div>
    </aside>
    <div class="admin-main">${body}</div>
  </div>`;
}
function viewAdmin() {
  const c = s => slotTeams().filter(t => t.status === s).length;
  const st = curStage(), n = adminCounts(), p = plan();
  const total = S.settings.slots, used = usedSlots();
  const ms = st && st.status !== 'draft' ? st.groups.flatMap(g => g.matches.map(m => ({ g, m }))) : [];
  const done = ms.filter(x => x.m.resultStatus === 'approved').length;
  const pct = ms.length ? Math.round(done / ms.length * 100) : 0;
  // Alerts: things that need a person now.
  const alerts = [];
  if (n.pending) alerts.push(['warn', `${n.pending} team${n.pending > 1 ? 's' : ''} waiting for approval`, '#/admin/teams', 'Review']);
  if (n.results) alerts.push(['warn', `${n.results} result${n.results > 1 ? 's' : ''} to check`, '#/admin/results', 'Approve']);
  if (n.subs) alerts.push(['warn', `${n.subs} substitute request${n.subs > 1 ? 's' : ''} to answer`, '#/admin/teams', 'Review']);
  if (n.complaints) alerts.push(['bad', `${n.complaints} open complaint${n.complaints > 1 ? 's' : ''}`, '#/admin/complaints', 'Answer']);
  if (n.waFail) alerts.push(['bad', `${n.waFail} WhatsApp message${n.waFail > 1 ? 's' : ''} failed`, '#/admin/whatsapp', 'Follow up']);
  if (n.wa) alerts.push(['acc', `${n.wa} captain message${n.wa > 1 ? 's' : ''} ready to send`, '#/admin/whatsapp', 'Send']);
  const noRoom = ms.filter(x => x.m.status === 'checkin' && !x.m.roomId).length;
  if (noRoom) alerts.push(['warn', `${noRoom} match${noRoom > 1 ? 'es' : ''} in check-in without room details`, '#/room', 'Open']);
  if (st && st.wcTray && st.wcTray.length) alerts.push(['acc', `${st.wcTray.length} Wild Card${st.wcTray.length > 1 ? 's' : ''} to place in groups`, '#/admin/stages', 'Place']);
  const regBars = [['Approved', c('approved'), 'ok'], ['Pending', c('pending'), 'warn'], ['Waitlist', c('waitlist'), 'acc'], ['Rejected', c('rejected'), 'bad']];
  const regMax = Math.max(1, ...regBars.map(b => b[1]));
  const live = ms.filter(x => x.m.status === 'live' || x.m.status === 'room' || x.m.status === 'checkin');
  const next = ms.filter(x => !mDone(x.m) && x.m.status === 'scheduled').slice(0, 5);
  const timeline = [...live, ...next].slice(0, 7);
  const greet = (h => h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening')(new Date().getHours());
  return `<div class="dash-head"><div><div class="eyebrow">${greet}</div><h1>Dashboard</h1><p class="sub">${esc(S.settings.name)} · ${st ? esc(st.name) + ' · ' + st.status : 'Registration ' + (S.settings.regOpen ? 'open' : 'closed')}</p></div>
    <div class="row"><a class="btn ghost" href="#/overview">Public site</a>${st && st.status === 'published' ? '<a class="btn" href="#/room">Room panel</a>' : '<a class="btn" href="#/admin/stages">Stages & groups</a>'}</div></div>
  ${S.teams.length ? '' : `<div class="notice" style="margin-bottom:16px">No teams yet. Open <a href="#/admin/settings">Settings</a> and click <b>Load sample data</b> to try the full flow with 252 teams.</div>`}
  <div class="kgrid">
    <div class="kcard"><span>Slots filled</span><b>${used}<small>/${total}</small></b><div class="bar"><i style="width:${total ? Math.min(100, used / total * 100) : 0}%"></i></div></div>
    <div class="kcard"><span>Approved teams</span><b>${c('approved') + wcTeams().length}</b><em>${wcTeams().length} Wild Card${wcTeams().length === 1 ? '' : 's'}</em></div>
    <div class="kcard"><span>${st ? esc(st.name) + ' progress' : 'Current stage'}</span><b>${st ? pct + '<small>%</small>' : '—'}</b>${st ? `<div class="bar"><i style="width:${pct}%"></i></div>` : '<em>Not started</em>'}</div>
    <div class="kcard"><span>Needs attention</span><b>${n.pending + n.results + n.complaints + n.waFail}</b><em>approvals, results, complaints</em></div>
  </div>
  <div class="dgrid">
    <div class="card"><div class="row between"><h3>Next step</h3><span class="eyebrow" style="font-size:10px">Guide</span></div><div class="nextstep">${nextAdminStep()}</div>
      <h3 style="margin-top:18px">Needs attention</h3>
      ${alerts.length ? alerts.map(([k, t, h, b]) => `<a class="alert a-${k}" href="${h}"><i></i><span>${t}</span><b>${b} →</b></a>`).join('') : '<p class="muted small">All clear. Nothing waiting.</p>'}
    </div>
    <div class="card"><h3>Registrations</h3>
      ${regBars.map(([l, v, k]) => `<div class="hbar"><span>${l}</span><div><i class="h-${k}" style="width:${v / regMax * 100}%"></i></div><b>${v}</b></div>`).join('')}
      <div class="row between small muted" style="margin-top:10px"><span>Form ${S.settings.regOpen && !S.stages.length ? 'open' : 'closed'} · closes ${fmtDate(S.settings.regCloses)}</span><a href="#/admin/teams">All teams →</a></div>
    </div>
    <div class="card"><div class="row between"><h3>${st && st.status === 'published' ? 'Match timeline' : 'Matches'}</h3>${ms.length ? `<span class="small muted">${done}/${ms.length} approved</span>` : ''}</div>
      ${timeline.length ? timeline.map(({ g, m }) => `<a class="tl" href="#/room?m=${m.id}"><span class="tl-t">${matchDate(st, m)} · ${m.time}</span><span class="tl-n">${gName(st, g, 1)} · M${m.no} <span class="muted small">${esc(m.map)}</span></span>${matchBadge(m)}</a>`).join('') : `<p class="muted small">${st && st.status === 'published' ? 'All matches have results.' : 'Matches appear here after a stage is published.'}</p>`}
    </div>
    <div class="card"><h3>Stage groups</h3>
      ${st && st.status !== 'draft' ? `<div class="gprog">${st.groups.map(g => { const d = g.matches.filter(m => m.resultStatus === 'approved').length; return `<div title="Group ${GL(g.label)}: ${d}/${g.matches.length}"><span>${st.final ? 'F' : GL(g.label)}</span><i style="height:${d / g.matches.length * 100}%"></i></div>`; }).join('')}</div><p class="small muted">Each bar = matches with approved results in that group.</p>` : '<p class="muted small">No published stage yet.</p>'}
    </div>
  </div>
  ${dashAnalytics(st)}
  ${dashResults()}
  <div class="dgrid two">
    <div class="card"><h3>Stage plan</h3>${planLine(p)}</div>
    <div class="card"><div class="row between"><h3>Recent activity</h3><a class="small" href="#/admin/log">All →</a></div>
      ${S.log.slice(0, 7).map(l => `<div class="act"><span class="muted small">${new Date(l.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span><span><b>${esc(l.action)}</b> <span class="muted">${esc(l.what || '')}</span></span></div>`).join('') || '<p class="muted small">No activity yet.</p>'}
    </div>
  </div>`;
}
// Admin dashboard analytics: top teams of the current stage (bars), kills per finished match (trend), key numbers.
function dashAnalytics(st) {
  if (!st || st.status === 'draft') return '';
  const rows = overallRows(st).slice(0, 6), max = Math.max(1, ...rows.map(r => r.points));
  const done = st.groups.flatMap(g => g.matches.map(m => ({ g, m }))).filter(x => x.m.resultStatus === 'approved' && x.m.results)
    .sort((a, b) => a.m.day - b.m.day || a.m.time.localeCompare(b.m.time));
  const km = done.map(x => Object.values(x.m.results).reduce((a, r) => a + (r.noShow ? 0 : r.kills || 0), 0)), kmax = Math.max(1, ...km);
  const total = km.reduce((a, b) => a + b, 0), noShows = done.reduce((a, x) => a + Object.values(x.m.results).filter(r => r.noShow).length, 0);
  const best = km.length ? km.indexOf(Math.max(...km)) : -1;
  if (!rows.length) return '';
  return `<div class="an-grid">
    <div class="card"><div class="row between"><h3>Top teams · ${esc(st.name)}</h3><a class="small" href="#/leaderboard">Standings →</a></div>
      <div class="an-bars">${rows.map(r => `<div class="an-bar" title="${esc(team(r.teamId)?.name || '')}: ${r.points} points"><b>${r.points}</b><i style="height:${Math.max(4, r.points / max * 150)}px"></i><span>${esc(team(r.teamId)?.name || '?')}</span></div>`).join('')}</div></div>
    <div class="card"><div class="row between"><h3>Kills per match</h3><span class="small muted">${done.length} results</span></div>
      ${km.length ? `<div class="an-spark">${km.map((k, i) => `<i style="height:${Math.max(3, k / kmax * 100)}%" title="${gName(st, done[i].g, 1)} · Match ${done[i].m.no}: ${k} kills"></i>`).join('')}</div>` : '<p class="muted small">After the first approved result.</p>'}
      <div class="an-kv"><div><b>${km.length ? (total / km.length).toFixed(1) : 0}</b><span>Avg kills</span></div><div><b>${best >= 0 ? km[best] : 0}</b><span>Best match</span></div><div><b>${noShows}</b><span>No-shows</span></div></div></div>
  </div>`;
}
function nextAdminStep() {
  const st = curStage();
  if (!S.teams.length) return 'Load sample data or wait for registrations.';
  if (!st) return S.teams.some(t => t.status === 'pending') ? 'Approve pending teams in <a href="#/admin/teams">Teams</a>, then generate Stage 1 in <a href="#/admin/stages">Stages & groups</a>.' : 'Generate Stage 1 in <a href="#/admin/stages">Stages & groups</a>.';
  if (st.status === 'draft') return `Check ${st.name} groups${st.wcTray.length ? ' and place the Wild Cards' : ''}, then publish in <a href="#/admin/stages">Stages & groups</a>.`;
  if (st.status === 'published' && !allApproved(st)) return `Run ${st.name} matches in the <a href="#/room">Room panel</a> (or use <b>Simulate results</b> in Stages & groups), then approve results.`;
  if (st.status === 'published') return `All ${st.name} results approved. ${st.final ? 'Finish the tournament' : 'Approve qualifiers'} in <a href="#/admin/stages">Stages & groups</a>.`;
  if (st.final) return 'Tournament finished 🏆 See the <a href="#/leaderboard">leaderboard</a>.';
  return 'Generate the next stage in <a href="#/admin/stages">Stages & groups</a>.';
}
// Leading path entries that can't change any more: that stage already has its teams placed (it exists),
// or the stage before it has finished (its qualifiers are approved). A running stage's next count stays editable.
function lockedPathCount() {
  let k = 0;
  while (S.stages[k + 1] || (S.stages[k] && S.stages[k].status === 'done')) k++;
  return k;
}
// The stage editor in Settings. Everything is the admin's choice: Stage 1 (= Total slots), the number of stages,
// each stage's team count and the Grand Final's size. Groups (count ÷ 12) and qualifiers are worked out from the counts.
function pathEditor(slots, wc, path, wcStage, wcCount, mts, names) {
  const locked = lockedPathCount(), n = path.length;
  names = names && names.length === n + 1 ? names : remapNames(names || stageNames(), n + 1);
  const name = i => names[i] || E.defaultStageName(i, n + 1);
  const nameInput = i => `<input name="sname" data-act="sname" data-i="${i}" maxlength="24" value="${esc(names[i])}" placeholder="${E.defaultStageName(i, n + 1)}" aria-label="Name of stage ${i + 1}" title="Stage name (letters, numbers, spaces)">`;
  mts = mts && mts.length === n + 1 ? mts : remapMts(mts || stageMatches(), n + 1);
  // Matches per group for each stage; fixed once that stage is published (its matches exist).
  const mtLock = i => S.stages[i] && S.stages[i].status !== 'draft';
  const mtInput = i => `<input name="mt" data-i="${i}" type="number" min="1" max="30" value="${mts[i]}" ${mtLock(i) ? 'disabled title="Locked: this stage\'s matches are already scheduled"' : ''} aria-label="${name(i)}: matches per group">`;
  const p = E.planPath(slots, wc, path, wcStage), started = S.stages.length > 0;
  const groupsOf = c => (Number(c) % E.GROUP_SIZE === 0 && c >= E.GROUP_SIZE) ? `${c / E.GROUP_SIZE} group${c / E.GROUP_SIZE > 1 ? 's' : ''}` : '<span style="color:var(--ff-red)">not a multiple of 12</span>';
  const why = k => { const st = S.stages[k + 1]; return !st ? 'the stage before has finished' : st.status === 'draft' ? 'teams already placed' : st.status === 'done' ? 'already played' : 'this stage has started'; };
  const rows = path.map((c, k) => {
    const i = k + 1, prev = p[k], final = k === n - 1, lock = k < locked, joining = wc && wcStage === i ? wc : 0;
    const before = k ? Number(path[k - 1]) : Number(slots), q = Number(c) - joining, groups = Math.ceil(before / E.GROUP_SIZE);
    const bad = Number(c) % E.GROUP_SIZE || c < E.GROUP_SIZE ? '' : q >= before ? `must be fewer than the ${before} teams in ${name(k)}${joining ? ` (${joining} of them are Wild Cards)` : ''}`
      : q < groups ? `too few: ${name(k)} has ${groups} groups, so at least ${groups + joining} teams` : '';
    const from = bad ? `<span style="color:var(--ff-red)">${bad}</span>` : prev && prev.advancing > 0 && !(Number(c) % E.GROUP_SIZE) ? `${prev.advancing} from ${name(k)} (${qualText(prev.topN, prev.extra)} of ${prev.sizes.length} groups)${joining ? ` + ${joining} Wild Cards` : ''}` : '';
    const input = `<input name="path" data-act="path" data-k="${k}" type="number" min="12" step="12" value="${c}" ${lock ? `disabled title="Locked: ${why(k)}"` : ''} aria-label="${name(i)} teams">`;
    const note = final ? `${groupsOf(c)} · the champion is decided here${Number(c) > E.GROUP_SIZE ? ' (best total points across the groups)' : ''}` : groupsOf(c);
    return `<div class="path-row${final ? ' final' : ''}"><div class="sn">${nameInput(i)}</div><div>${input}</div><div>${mtInput(i)}</div>
      ${!final && !lock ? `<button type="button" class="btn ghost small" data-act="pathDel" data-k="${k}" title="Remove this stage" aria-label="Remove ${name(i)}">✕</button>` : '<i></i>'}
      <span class="small muted">${lock ? `<b style="color:var(--ink)">Locked: ${why(k)}.</b> ` : ''}${note}${from ? ' · ' + from : ''}</span></div>`;
  }).join('');
  const wcOpts = path.map((_, k) => `<option value="${k + 1}" ${wcStage === k + 1 ? 'selected' : ''} ${k + 1 < S.stages.length ? 'disabled' : ''}>${name(k + 1)}</option>`).join('');
  return `<div class="pf" style="margin-top:10px"><div><label>Number of stages (incl. Grand Final)</label><input name="stageCount" data-act="pathCount" type="number" min="2" max="21" value="${n + 1}"></div>
      <div><label>Teams per group</label><input value="12 (fixed)" disabled title="Every group always has exactly 12 teams"></div></div>
    <div class="path"><div class="path-row path-head"><em>Stage name</em><em>Teams</em><em title="Matches each group plays in this stage">Matches</em><em></em></div><div class="path-row"><div class="sn">${nameInput(0)}</div><div><input name="slots" data-act="pathBase" type="number" min="24" max="4992" step="12" value="${slots}" ${started ? 'disabled title="Locked: Stage 1 has started"' : ''} aria-label="Stage 1 teams (total slots)"></div><div>${mtInput(0)}</div><i></i>
      <span class="small muted">${started ? '<b style="color:var(--ink)">Locked: Stage 1 has started.</b> ' : ''}${groupsOf(slots)} · this is the Total slots teams register for</span></div>${rows}</div>
    ${locked < n - 1 ? '<div class="row" style="margin-top:8px"><button type="button" class="btn ghost small" data-act="pathAdd">+ Add a stage before the Grand Final</button></div>' : ''}
    ${wcBlock(wc, wcStage, wcOpts, wcCount)}`;
}
// ---------- template editor (Settings) ----------
// Save a template and the numbers that follow from it (registered slots, Wild Card places, final mode).
function applyTemplate(key, counts) {
  const tpl = E.TEMPLATES[key], rows = E.tplPlan(tpl, counts), fin = rows[rows.length - 1], s = S.settings;
  s.template = key; s.tplCounts = counts || {};
  s.slots = rows.find(r => r.entry === 'slots').entering;
  s.wildCards = rows.reduce((a, r) => a + (r.wcJoin || 0), 0);
  s.finalMode = fin.mode === 'rush' ? 'rush' : 'normal'; if (fin.rushTarget) s.rushTarget = fin.rushTarget;
}
// The numbers typed in the template editor (locked rows keep what the stage really has).
function readTplCounts(form, tpl) {
  const out = {}, val = n => { const el = form.querySelector(`[name="${n}"]`); return el ? Math.floor(Number(el.value)) : undefined; };
  tpl.stages.forEach(d => { const st = stageByKey(d.key), o = {};
    const t = st ? st.entering : val('tt_' + d.key), q = st && st.status === 'done' ? (st.qualified || []).length : val('tq_' + d.key);
    if (Number.isFinite(t)) o.total = t; if (Number.isFinite(q)) o.qualified = q; out[d.key] = o; });   // matches: the template's own
  return out;
}
const LANE = { underdog: 'Underdog path', wc: 'Wild Card path', main: '' };
// One row per fixed stage: name, Total, Qualified, MT, and what follows from them (groups, who qualifies, Wild Cards joining).
function tplEditor(key, counts) {
  const tpl = E.TEMPLATES[key], rows = E.tplPlan(tpl, counts), errs = E.checkTemplate(tpl, counts, tplLockedKeys(), tplDoneKeys());
  const nameOf = k => tpl.stages.find(d => d.key === k).name;
  const shape = r => r.kind === 'cs' ? `${r.units} ClashSquad pair${r.units > 1 ? 's' : ''} · best of ${r.bestOf}` : r.kind === 'paired' ? `3 groups of ${r.unitSize} (${(r.labels || ['1', '2', '3']).join(', ')}) · lobbies play in pairs: ${(r.labels || ['1', '2', '3']).slice(0, 2).join(' vs ')}, … (12 per lobby)` : r.units === 1 ? `1 lobby of ${r.entering}` : `${r.units} groups of 12`;
  const lanes = [...new Set(rows.map(r => r.path))];
  const row = r => { const st = stageByKey(r.key), lockT = !!st, lockQ = st && st.status === 'done';
    const qual = r.final ? 'the champion is decided here' + (r.mode === 'rush' ? ` · Champion Rush ${r.rushTarget} pts` : '') : r.kind === 'cs' ? `${r.advancing} pair winners go through` : `${qualText(r.topN, r.extra)} of ${r.units} group${r.units > 1 ? 's' : ''} → ${r.advancing} go through`;
    const join = r.entry === 'slots' ? ' · registered teams (Total slots)' : r.entry === 'wc' ? ` · ${r.entering} Wild Card teams` : r.wcJoin > 0 ? ` · ${r.wcJoin} Wild Cards join (${r.entering} − ${r.inQ} from ${r.from.map(nameOf).join(' + ')})` : ` · from ${r.from.map(nameOf).join(' + ')}`;
    return `<div class="path-row${r.final ? ' final' : ''}"><div class="sn"><input value="${esc(r.name)}" disabled aria-label="Stage name (fixed)"></div>
      <div><input name="tt_${r.key}" data-act="tplCount" type="number" min="2" value="${r.entering}" ${lockT ? 'disabled title="Locked: this stage is generated"' : ''} aria-label="${esc(r.name)} total teams"></div>
      <div><input name="tq_${r.key}" data-act="tplCount" type="number" min="1" value="${r.final ? '' : r.advancing}" ${r.final || r.kind === 'cs' || lockQ ? 'disabled' : ''} placeholder="–" aria-label="${esc(r.name)} qualified teams"></div>
      <div><input class="tpl-wc${r.wcJoin > 0 ? ' on' : ''}" value="${r.entry === 'slots' ? '–' : r.wcJoin}" disabled title="Wild Cards joining = Total − teams qualifying into this stage" aria-label="${esc(r.name)} Wild Cards joining"></div>
      <span class="small muted">${lockT ? '<b style="color:var(--ink)">Locked: generated.</b> ' : ''}${r.shapeError ? `<span style="color:var(--ff-red)">${esc(r.shapeError)}</span>` : shape(r) + ' · ' + qual + join}</span></div>`; };
  return `<input type="hidden" name="template" value="${key}">
    <p class="small muted" style="margin:8px 0 0"><b style="color:var(--ink)">${esc(tpl.label)}</b>: the stages are fixed. Change only each stage's <b style="color:var(--ink)">Total</b> and <b style="color:var(--ink)">Qualified</b> teams. The <b style="color:var(--ink)">Wild Cards</b> column fills itself: a stage's Total minus the teams qualifying into it.</p>
    <div class="path tpl-ed"><div class="path-row path-head"><em>Stage</em><em>Total</em><em>Qualified</em><em title="Worked out: Total − teams qualifying in">Wild Cards</em></div>
    ${lanes.map(l => `${LANE[l] ? `<div class="tpl-lane">${LANE[l]}</div>` : lanes.length > 1 ? '<div class="tpl-lane">Main stages</div>' : ''}${rows.filter(r => r.path === l).map(row).join('')}`).join('')}</div>
    <p class="small muted" style="margin:6px 0 0">Registered slots: <b style="color:var(--ink)">${rows.find(r => r.entry === 'slots').entering}</b> · Wild Card places: <b style="color:var(--ink)">${rows.reduce((a, r) => a + (r.wcJoin || 0), 0)}</b>${rows.slice(-1)[0].mode === 'rush' ? ` · Grand Final: Champion Rush ${rows.slice(-1)[0].rushTarget} pts` : ''}</p>
    ${errs.length ? `<div class="notice" style="border-color:var(--ff-red);margin-top:8px"><b>Fix before saving:</b> ${esc(errs[0])}</div>` : ''}`;
}
// Wild Cards are optional. On: how many (a multiple of 12, counted in team places) and the stage they join. Off: only registered teams play.
// They can be changed until the Wild Cards have joined a stage.
function wcBlock(wc, wcStage, wcOpts, wcCount) {
  const lock = wcJoined(), count = wc || Math.floor(Number(wcCount)) || E.GROUP_SIZE, bad = !lock && wc % E.GROUP_SIZE;
  return `<div class="wc-opt"><label class="check" style="color:var(--ink)"><input type="checkbox" name="wcOn" data-act="pathWcOn" ${wc ? 'checked' : ''} ${lock ? 'disabled' : ''}> Wild Card teams in this tournament</label>
    ${wc ? `<div class="pf"><div><label>How many Wild Card teams (multiple of 12)</label><input name="wildCards" data-act="pathBase" type="number" min="12" step="12" value="${count}" ${lock ? 'disabled' : ''}></div>
      <div><label>They join at</label><select name="wcStage" data-act="pathWc" ${lock ? 'disabled' : ''}>${wcOpts}</select></div></div>
      <p class="small muted" style="margin:4px 0 0">${lock ? 'Locked: the Wild Cards have already joined.' : bad ? `<span style="color:var(--ff-red)">${wc} is not a multiple of 12. Use 12, 24, 36 …</span>` : `${wc} Wild Card teams = ${wc / E.GROUP_SIZE} group${wc > E.GROUP_SIZE ? 's' : ''} worth of places in the stage they join. Invite them on the Wild Cards page.`}</p>`
    : `<input type="hidden" name="wildCards" value="${count}"><p class="small muted" style="margin:4px 0 0">No Wild Cards: only the registered teams play. Tick the box to invite teams straight into a later stage.</p>`}</div>`;
}
const fixWc = (wc, path, ws, slots = S.settings.slots) => !wc ? 0 : ws >= 1 && ws <= path.length ? ws : E.defaultWcStage(path, wc, slots);
// After the admin changes one count: keep the counts before it and the Grand Final, keep later counts that still fit,
// and spread the rest evenly so the number of stages stays the same.
function tidyPath(slots, wc, path, wcStage, from) {
  path = path.map(Number);
  const fin = path[path.length - 1], last = path.length - 1;
  if (from >= last) return { path, wcStage: fixWc(wc, path, wcStage, slots) };   // the final changed: nothing comes after it
  const keep = path.slice(0, Math.max(0, from + 1));
  for (let j = keep.length; j < last; j++) {
    const c = path[j], prev = keep.length ? keep[keep.length - 1] : slots;
    if (c % E.GROUP_SIZE || c < E.GROUP_SIZE || c >= prev || c <= fin) break;
    keep.push(c);
  }
  const out = keep.length === last ? [...keep, fin] : E.spreadPath(slots, path.length + 1, fin, keep) || [...keep, ...path.slice(keep.length)];
  return { path: out, wcStage: fixWc(wc, out, wcStage, slots) };
}
// Re-draw the editor from what is typed in the form (after a count, the slots, the Wild Cards, the number of stages or the format changes).
function refreshPathEd(form, change) {
  const slots = Math.floor(Number(form.elements.slots.value)) || S.settings.slots;
  const count = Math.floor(Number(form.elements.wildCards?.value)) || E.GROUP_SIZE;
  const wc = form.elements.wcOn?.checked ? count : 0;
  let path = [...form.querySelectorAll('[name=path]')].map(i => Number(i.value)), wcStage = Number(form.elements.wcStage?.value) || 0;
  const mts = [...form.querySelectorAll('[name=mt]')].map(i => Math.floor(Number(i.value)) || E.MATCHES);
  const names = [...form.querySelectorAll('[name=sname]')].map(i => E.cleanStageName(i.value));
  const res = change(slots, wc, path, wcStage, mts, names); if (!res) return;
  form.querySelector('#pathEd').innerHTML = pathEditor(slots, wc, res.path, res.wcStage, count, res.mts || remapMts(mts, res.path.length + 1), res.names || remapNames(names, res.path.length + 1));
}
function viewSettings() {
  const s = S.settings;
  const probs = formatProblems();
  return `${adminTabs('admin/settings')}<h1>Settings</h1>
  <div class="grid g2"><div class="card"><form data-form="settings">
    <label>Tournament name</label><input name="name" value="${esc(s.name)}">
    <label>Prize pool (shown on the site)</label><input name="prize" value="${esc(s.prize || '')}" placeholder="₹50,000">
    <label>Organiser</label><input name="organiser" value="${esc(s.organiser || '')}">
    <label>Tournament starts</label><input name="startDate" type="date" value="${esc(s.startDate || '')}">
    ${Cloud.on ? `<label>Email sender (verified in Brevo)</label><input name="emailFrom" type="email" value="${esc(s.emailFrom || '')}" placeholder="you@gmail.com">
    <label>Email sender name</label><input name="emailName" value="${esc(s.emailName || '')}" placeholder="${esc(s.name)}">` : ''}
    <label>Registration closes</label><input name="regCloses" type="date" value="${esc(s.regCloses)}">
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" name="regOpen" ${s.regOpen ? 'checked' : ''}> Registration open</label>
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" name="notifyPaused" ${s.notifyPaused ? 'checked' : ''}> Pause captain messages</label>
    <h3 style="margin-top:20px">Tournament logo</h3>
    <div class="row">${logoOk() ? `<img class="set-logo" src="${s.logo}" alt="Tournament logo">` : '<span class="set-logo none">JC</span>'}
      <div><input type="file" accept="image/png,image/jpeg,image/webp" data-act="tlogo" aria-label="Upload tournament logo"><p class="small muted" style="margin:4px 0 0">PNG, JPG or WEBP. Shown in the header, the hero and the admin panel.${logoOk() ? ' <a href="#" data-act="tlogoRemove">Remove logo</a>' : ''}</p></div></div>
    <h3 style="margin-top:20px">Format</h3>
    <label>Bracket format</label>${formatSelect(s, 'preset')}
    <p class="small muted" style="margin:4px 0 0">Every group has exactly <b style="color:var(--ink)">12 teams</b>. Choose how many stages you want and how many teams play each one, the Grand Final included (multiples of 12). Stage 1 is the number of slots teams register for. The groups and who qualifies follow from the counts.</p>
    <div id="pathEd">${tplOn() ? tplEditor(s.template, s.tplCounts) : pathEditor(s.slots, Number(s.wildCards) || 0, bracket().path, bracket().wcStage, s.wcLast, stageMatches(), stageNames())}</div>
    <div class="pf" id="finalModeBox" ${tplOn() ? 'hidden' : ''}><div><label>Grand Final mode</label><select name="finalMode"><option value="normal" ${s.finalMode !== 'rush' ? 'selected' : ''}>Normal: most points wins</option><option value="rush" ${s.finalMode === 'rush' ? 'selected' : ''}>Champion Rush</option></select></div>
      <div><label>Champion Rush points target</label><input name="rushTarget" type="number" min="1" max="999" value="${Number(s.rushTarget) || 80}"></div></div>
    <p class="small muted">These apply to stages generated from now on. A stage still in draft can be changed on the Stages page.</p>
    ${probs.length ? `<div class="notice" style="border-color:var(--ff-red)"><b>The stage team counts need fixing.</b> ${esc(probs[0])}.</div>` : ''}
    <h3 style="margin-top:20px">Rules page</h3>
    <label>Match day rules (one per line)</label><textarea name="rulesMatch" rows="5">${esc((s.rulesMatch?.length ? s.rulesMatch : RULES_MATCH).join('\n'))}</textarea>
    <label>Fair play rules (one per line)</label><textarea name="rulesFair" rows="4">${esc((s.rulesFair?.length ? s.rulesFair : RULES_FAIR).join('\n'))}</textarea>
    <div id="setErr" role="alert"></div>
    <div class="row" style="margin-top:12px"><button class="btn">Save settings</button></div>
  </form></div>
  <div class="card"><h3>Demo data</h3><div class="row"><button class="btn ghost" data-act="sample">Load sample teams (registration open)</button><button class="btn ghost" data-act="demoTour">Load demo tournament (Stage 3 live)</button><button class="btn red" data-act="reset">Reset everything</button></div>
    <div class="row" style="margin-top:8px">${Object.values(E.TEMPLATES).map(t => `<button class="btn ghost small" data-act="demoTpl" data-k="${t.key}">Demo: ${esc(t.label)}</button>`).join('')}</div>
    <p class="small muted">Each button replaces ALL teams, stages and results${Cloud.on ? ' in the database' : ' in this browser'}. <b>Sample teams</b>: 252 teams + 12 Wild Cards with registration open. <b>Demo tournament</b>: the same teams with Stages 1–2 played and Stage 3 live (groups, matches, standings). <b>Reset everything</b>: empty, with registration open so the Register page works. <b>Demo: template</b>: that roadmap template with sample teams, played up to a live stage.</p></div></div>`;
}
let teamFilter = { q: '', status: 'all' }, emailLogRows = null;
let showPw = false, pwResult = null;
let loginNote = {};   // per team: why a login email was not sent
const emailReady = () => !!(S.settings.emailFrom || '').trim();
// Admin: a team's current password (online only). Passwords sent before the update are stored only as a hash.
function pwCell(t) {
  const r = pwInfo(t);
  const pw = r && r.password;
  const val = !r ? '<span class="muted">Not set</span>' : !pw ? '<span class="muted" title="Sent before passwords were saved for the admin">Hidden · set a new one</span>'
    : showPw ? `<code class="pw">${esc(pw)}</code> <button class="btn ghost small" data-act="copy" data-text="${esc(pw)}" title="Copy password">Copy</button>` : '<code class="pw">••••••••••</code>';
  return `${val}<br><a class="small" href="#/admin/team/${t.id}">Change</a>`;
}
function passwordCard(t) {
  const r = pwInfo(t), pw = r && r.password;
  const by = r && r.set_by ? { admin: 'set by admin (temporary)', email: 'emailed to the captain (temporary)', team: 'set by the team' }[r.set_by] || r.set_by : '';
  return `<div class="card glass" id="pw" style="max-width:720px;margin-top:14px"><h3>Login password</h3>
    <p class="small muted">The team logs in on My Team with <b>${esc(t.players[0].email)}</b> or <b>${esc(t.code || '')}</b> and this password. A password you set here is temporary: the team must choose its own at the next login, and you see the new one here.</p>
    <div class="pw-now">${pw ? `<code class="pw big">${esc(pw)}</code> <button class="btn ghost small" data-act="copy" data-text="${esc(pw)}">Copy</button>`
      : r ? '<span class="muted">Hidden: this password was emailed before the admin could see passwords. Set a new one to see it.</span>' : '<span class="muted">No password yet.</span>'}
      ${r && r.set_at ? `<div class="small muted">Changed ${new Date(r.set_at).toLocaleString('en-IN')}${by ? ' · ' + esc(by) : ''}</div>` : ''}</div>
    ${pwResult && pwResult.id === t.id ? `<div class="notice" style="margin-top:10px">New password saved${pwResult.emailed ? ' and emailed to the captain' : ''}. The team's old logins were signed out.</div>` : ''}
    <form data-form="setpw" data-id="${t.id}" style="margin-top:12px" autocomplete="off">
      <label>New password</label><input name="pw" maxlength="40" placeholder="Leave empty to make a random one" autocomplete="new-password" spellcheck="false">
      <label class="check"><input type="checkbox" name="email"> Also email it to the captain (${esc(t.players[0].email)})</label>
      <div class="row" style="margin-top:10px"><button class="btn">Set password</button></div>
      <p class="small muted">6–40 characters, no spaces. Saving signs the team out on every device. Every change goes in the Activity log.</p>
    </form></div>`;
}
// The same In Game Name (or a look-alike, e.g. KUTTY and ᴋᴜᴛᴛʏ) registered in more than one team. Allowed (they can
// be different people), but the admin should know: on screenshots such a name is matched by its teammates.
let sameNameOpen = false;
function sameNameCard() {
  const teams = S.teams.filter(t => t.status !== 'rejected' && t.status !== 'withdrawn').map(t => ({ id: t.id, name: t.name, players: t.players.map(p => ({ uid: p.uid, name: p.name })) }));
  const groups = E.sameNames(teams);
  if (!groups.length) return '';
  const rows = groups.slice(0, sameNameOpen ? 200 : 6).map(list => `<tr><td><b>${esc(list[0].name)}</b></td><td class="small">${list.map(x => `${esc(x.name)} · <a href="#/admin/team/${x.teamId}">${esc(x.teamName)}</a> <span class="muted">UID ${esc(x.uid)}</span>`).join('<br>')}</td></tr>`).join('');
  return `<div class="card" style="margin-bottom:12px"><div class="row between"><h3>Same name in different teams · ${groups.length}</h3>${groups.length > 6 ? `<button class="btn ghost small" data-act="sameNameToggle">${sameNameOpen ? 'Show fewer' : 'Show all'}</button>` : ''}</div>
    <p class="small muted">These In Game Names look the same in more than one team (special letters and decorations ignored). That's allowed, since they can be different players with different UIDs. On screenshots, each is matched to the right team by the teammates next to it; if a rank shows only that one player, the admin is asked to check.</p>
    <div class="tw"><table><thead><tr><th>Name</th><th>Registered as</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}
// Admin: substitute requests from approved teams. Approving swaps the player in (and out of the team's substitute slot).
function subRequestsAdmin() {
  const all = S.subRequests || [], open = all.filter(r => r.status === 'open'), last = all.filter(r => r.status !== 'open').slice(0, 5);
  if (!all.length) return '';
  const who = p => `<b>${esc(p.name)}</b><br><span class="small muted">UID ${esc(p.uid)} · ${esc(p.mobile)}${p.email ? ' · ' + esc(p.email) : ''}</span>`;
  const out = r => { const t = team(r.teamId); return t ? `${esc(t.players[r.out - 1]?.name || '')} <span class="small muted">(Player ${r.out}${r.out === 1 ? ', captain' : ''})</span>` : ''; };
  return `<div class="card" style="margin:12px 0"><h3>Substitute requests ${open.length ? `<span class="badge b-warn">${open.length} open</span>` : ''}</h3>
    ${open.length ? `<div class="tw"><table><thead><tr><th>Team</th><th>Leaves</th><th>Comes in</th><th>Reason</th><th>Asked</th><th></th></tr></thead><tbody>
      ${open.map(r => `<tr><td>${tname(r.teamId)}</td><td>${out(r)}</td><td>${who(r.player)}</td><td class="small">${esc(r.reason || '—')}</td><td class="small">${new Date(r.at).toLocaleString('en-IN')}</td>
        <td><div class="row"><button class="btn small green" data-act="subDecide" data-id="${r.id}" data-v="yes">Approve</button><button class="btn small ghost" data-act="subDecide" data-id="${r.id}" data-v="no">Reject</button></div></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="small muted">No open requests.</p>'}
    ${last.length ? `<p class="small muted" style="margin-top:8px">Answered: ${last.map(r => `${tname(r.teamId)} → ${esc(r.player.name)} (${r.status})`).join(' · ')}</p>` : ''}</div>`;
}
function viewTeams() {
  const q = teamFilter.q.toLowerCase();
  const list = slotTeams().filter(t => (teamFilter.status === 'all' || t.status === teamFilter.status) &&
    (!q || t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q) || t.players.some(p => p.uid.includes(q) || p.mobile.includes(q))));
  const counts = {}; slotTeams().forEach(t => counts[t.uid] = 0);
  const flagged = t => {
    const others = S.teams.filter(o => o.id !== t.id && o.status !== 'rejected' && o.status !== 'withdrawn').flatMap(o => o.players);
    return t.players.some(p => others.some(o => o.uid === p.uid || o.mobile === p.mobile));
  };
  const shown = list.slice(0, 150);
  return `${adminTabs('admin/teams')}<div class="row between"><h1>Teams</h1><div class="row">
    <label class="btn ghost small" style="margin:0">Import Google Form CSV<input type="file" accept=".csv" data-act="import" hidden></label>
    <button class="btn ghost small" data-act="export">Export CSV</button>
    ${Cloud.on ? `<button class="btn ghost small" data-act="sendLoginsMissing" ${emailReady() ? '' : 'disabled title="Emails are off: add the sender email in Settings"'}>Email logins not sent yet</button><button class="btn ghost small" data-act="emailLog">Email log</button>` : ''}
    <button class="btn green small" data-act="approveAll">Approve all pending</button></div></div>
  ${subRequestsAdmin()}
  ${emailLogRows ? `<div class="card" style="margin-bottom:12px"><div class="row between"><h3>Email log</h3><button class="btn ghost small" data-act="emailLogClose">Close</button></div><div class="tw"><table><thead><tr><th>When</th><th>To</th><th>Type</th><th>Result</th></tr></thead><tbody>
    ${emailLogRows.map(l => `<tr><td class="small">${new Date(l.at).toLocaleString('en-IN')}</td><td class="small">${esc(l.to_email)}</td><td>${esc(l.kind)}</td><td class="small">${l.note ? esc(l.note) : l.status ? (l.status < 300 ? '✅ Accepted by Brevo' : '❌ ' + l.status) : '⏳ Sending'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No emails yet.</td></tr>'}</tbody></table></div></div>` : ''}
  ${Cloud.on && !emailReady() ? `<div class="notice" style="margin-bottom:12px"><b>Emails are off.</b> Login emails can't be sent until you add the sender email in <a href="#/admin/settings">Settings</a> (and the Brevo key in Supabase). Until then, set a password on the team's Edit page and share it with the captain yourself.</div>` : ''}
  <p class="sub">${usedSlots()}/${S.settings.slots} slots filled. CSV columns: Team name, then for each of 4 players: In Game Name, Mobile, Email, UID.</p>
  ${sameNameCard()}
  <div class="row" style="margin-bottom:10px"><input placeholder="Search team, Team ID, UID or mobile" value="${esc(teamFilter.q)}" data-act="search" style="max-width:320px">
    <select data-act="filter" style="max-width:160px">${['all', 'pending', 'approved', 'waitlist', 'rejected'].map(s => `<option ${s === teamFilter.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
  <div class="tw"><table><thead><tr><th>Slot</th><th>Team ID</th><th>Team</th><th>Captain</th><th>Players (UID)</th><th>Status</th>${Cloud.on ? `<th>Login email</th><th>Password <button class="btn ghost small" data-act="togglePw" title="Show or hide passwords">${showPw ? 'Hide' : 'Show'}</button></th>` : ''}<th></th></tr></thead><tbody>
  ${shown.map(t => `<tr><td>${t.slotNo || '—'}</td><td>${esc(t.code)}</td><td>${tname(t.id)}${flagged(t) ? ' <span class="badge b-bad">Duplicate player</span>' : ''}</td><td>${esc(t.players[0].name)}<br><span class="small muted">${esc(t.captainMobile)}</span></td>
    <td class="small">${t.players.map(p => esc(p.name) + ' (' + esc(p.uid) + ')').join('<br>')}</td><td>${statusBadge(t.status)}${t.reason ? '<br><span class="small muted">' + esc(t.reason) + '</span>' : ''}</td>
    ${Cloud.on ? `<td class="small">${S.loginSent?.[t.id] ? '✅ Sent ' + new Date(S.loginSent[t.id]).toLocaleDateString('en-IN') : '<span class="muted">Not sent</span>'}<br><button class="btn ghost small" data-act="sendLogin" data-id="${t.id}" ${emailReady() ? '' : 'disabled title="Emails are off: add the sender email in Settings"'}>${S.loginSent?.[t.id] ? 'Resend' : 'Email login'}</button>${loginNote[t.id] ? `<div class="small" style="color:var(--red);margin-top:4px">${esc(loginNote[t.id])}</div>` : ''}</td><td class="small">${pwCell(t)}</td>` : ''}
    <td><div class="row"><a class="btn ghost small" href="#/admin/team/${t.id}">Edit</a><button class="btn red small" data-act="deleteTeam" data-id="${t.id}">Delete</button></div>${S.stages.length ? '' : `<div class="row" style="margin-top:6px">${t.status !== 'approved' && t.status !== 'waitlist' ? `<button class="btn green small" data-act="approve" data-id="${t.id}">Approve</button>` : ''}${t.status !== 'rejected' ? `<button class="btn red small" data-act="reject" data-id="${t.id}">Reject</button>` : ''}</div>`}</td></tr>`).join('')}
  </tbody></table></div>${list.length > shown.length ? `<p class="small muted">Showing 150 of ${list.length}. Use search to find a team.</p>` : ''}`;
}
let wcErrors = [], wcDraft = null;
function viewWildcards() {
  const list = S.teams.filter(t => t.entry === 'WC');
  if (!wcOn() && !list.length) return `${adminTabs('admin/wildcards')}<h1>Wild Cards</h1><div class="card"><p><b>Wild Cards are off</b> for this tournament: only the registered teams play.</p>
    <p class="small muted">To invite teams straight into a later stage, tick <b>Wild Card teams in this tournament</b> in <a href="#/admin/settings">Settings → Format</a>.</p></div>`;
  const d = wcDraft || { name: '', players: [{}, {}, {}, {}] };
  const active = list.filter(t => t.status !== 'rejected' && t.status !== 'withdrawn').length;
  const open = S.wcInvites.filter(i => i.status === 'open');
  const left = Math.max(0, S.settings.wildCards - active - open.length);
  const join = plan().find(s => s.wcJoin);
  const closed = wcClosed();
  const link = i => location.origin + location.pathname + '#/wildcard/' + i.token;
  const inviteText = i => `You're invited as a Wild Card team in ${S.settings.name}! Register your squad here (private link, do not share): ${link(i)}`;
  return `${adminTabs('admin/wildcards')}<h1>Wild Cards</h1><p class="sub">${active} of ${S.settings.wildCards} places used${open.length ? ' · ' + open.length + ' invite' + (open.length > 1 ? 's' : '') + ' waiting' : ''} · they join ${join ? '<b>' + join.name + '</b>' : 'a later stage'}. Wild Card teams are <b>not shown on the public site</b> until you place them and publish that stage.</p>
  <div class="card"><div class="row between"><h3>Wild Card teams</h3><span class="small muted">Edit any team's name, logo or players</span></div>
    ${list.length ? `<div class="tw"><table><thead><tr><th>Team ID</th><th>Team</th><th>Captain</th><th>Players (UID)</th><th>Status</th><th></th></tr></thead><tbody>${list.map(t => `<tr><td>${esc(t.code || '…')}</td><td>${tname(t.id)}<br><span class="small muted">${t.source === 'invite' ? 'Registered by invite' : 'Added by admin'}</span></td><td>${esc(t.players[0].name)}<br><span class="small muted">${esc(t.players[0].email)}</span></td>
      <td class="small">${t.players.map(p => esc(p.name) + ' (' + esc(p.uid) + ')').join('<br>')}</td><td>${statusBadge(t.status)}</td>
      <td><div class="row"><a class="btn ghost small" href="#/admin/team/${t.id}">Edit</a><button class="btn red small" data-act="deleteTeam" data-id="${t.id}">Delete</button>${!closed && t.status === 'pending' ? `<button class="btn green small" data-act="approve" data-id="${t.id}">Approve</button>` : ''}${!closed && t.status !== 'rejected' ? `<button class="btn red small" data-act="reject" data-id="${t.id}">Reject</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No Wild Card teams yet. Create an invite link below.</p>'}
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h3>Invite links</h3>
      <p class="small muted">Each link lets one team register as a Wild Card with the same form as everyone else. Send it privately by WhatsApp or email.</p>
      ${closed ? '<p class="muted">Wild Card entries are closed: the Wild Card stage has started.</p>' : left ? `<form data-form="wcinvite" class="row"><input name="note" placeholder="Who is it for? (e.g. Creator Kings)" maxlength="40" style="flex:1;min-width:180px"><button class="btn small">Create invite link</button></form>` : '<p class="muted small">All Wild Card places are used or invited. Raise the number in Settings to invite more.</p>'}
      ${S.wcInvites.length ? S.wcInvites.slice().reverse().map(i => `<div class="invite"><div class="row between"><b>${esc(i.note || 'Wild Card invite')}</b>${i.status === 'open' ? '<span class="badge b-acc">Waiting</span>' : i.status === 'used' ? '<span class="badge b-ok">Registered</span>' : '<span class="badge b-bad">Cancelled</span>'}</div>
        ${i.status === 'open' ? `<input readonly value="${esc(link(i))}" class="small" style="margin:8px 0">
        <div class="row"><button class="btn small" data-act="copy" data-text="${esc(link(i))}">Copy link</button>
          <a class="btn small ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(inviteText(i))}">WhatsApp</a>
          <button class="btn small ghost" data-act="wcRevoke" data-token="${i.token}">Cancel</button></div>
        <form data-form="wcemail" data-token="${i.token}" class="row" style="margin-top:8px"><input name="email" type="email" required placeholder="Captain email" value="${esc(i.email || '')}" style="flex:1;min-width:160px"><button class="btn small ghost">${i.emailedAt ? 'Resend email' : 'Send by email'}</button></form>
        ${i.emailedAt ? `<div class="small muted">📧 Emailed to ${esc(i.email)} · ${new Date(i.emailedAt).toLocaleString('en-IN')}</div>` : ''}`
        : i.status === 'used' ? `<div class="small muted">Used by ${i.teamId && team(i.teamId) ? tname(i.teamId) : 'a team'}</div>` : ''}</div>`).join('') : ''}
    </div>
    <div class="card"><details${wcErrors.length || wcDraft ? ' open' : ''}><summary><b>Or add a Wild Card team yourself</b></summary>
      ${closed || left === 0 && !wcDraft ? '<p class="muted small" style="margin-top:8px">No free Wild Card place.</p>' : `
      ${wcErrors.length ? `<div class="errors"><ul>${wcErrors.map(e => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
      <form data-form="wildcard" novalidate style="margin-top:8px"><label>Team name *</label><input name="teamName" value="${esc(d.name)}">${logoField(wcLogo)}${d.players.map((p, i) => playerFields('p', i, p)).join('')}
      <button class="btn">Add Wild Card</button></form>`}</details></div>
  </div>`;
}
// Private Wild Card registration page (opened from an invite link). Not linked anywhere public.
let wcCheck = {}, wcFormErrors = [];
function viewWcInvite(token) {
  let info;
  if (Cloud.on) {
    info = wcCheck[token];
    if (!info) { wcCheck[token] = { loading: true }; Cloud.wcInviteInfo(token).then(r => { wcCheck[token] = r || { ok: false }; render(); }, () => { wcCheck[token] = { ok: false }; render(); }); return '<p class="muted">Checking your invite…</p>'; }
    if (info.loading) return '<p class="muted">Checking your invite…</p>';
  } else {
    const i = S.wcInvites.find(x => x.token === token);
    info = i ? { ok: i.status === 'open', status: i.status } : { ok: false };
    if (i && wcClosed()) info = { ok: false, status: 'closed' };
  }
  if (!info.ok) return `<div class="card glass" style="max-width:520px;margin:auto;text-align:center"><h1>Invite not available</h1>
    <p class="muted">${info.status === 'used' ? 'This invite has already been used to register a team.' : info.status === 'revoked' ? 'This invite was cancelled by the organiser.' : info.status === 'closed' ? 'Wild Card entries are closed.' : 'This invite link is not valid. Ask the organiser for a new one.'}</p></div>`;
  const d = formDraft || { name: '', players: [{}, {}, {}, {}] };
  return `<div class="card glass" style="max-width:680px;margin:auto">
    <div class="eyebrow">★ Wild Card invitation</div><h1 style="margin:6px 0">${esc(S.settings.name)}</h1>
    <p class="sub">You've been invited as a Wild Card team. Fill in your squad below. Your team joins a later stage directly and stays private until the organiser places it.</p>
    ${wcFormErrors.length ? `<div class="errors"><b>Please fix:</b><ul>${wcFormErrors.map(e => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
    <form data-form="wcregister" data-token="${esc(token)}" novalidate>
      <label>Team name *</label><input name="teamName" value="${esc(d.name)}" required maxlength="30">
      ${logoField(formLogo)}
      ${d.players.map((p, i) => playerFields('p', i, p)).join('')}
      ${subFields(d)}
      ${waOptInField(d)}
      <label style="display:flex;gap:8px;align-items:flex-start;font-weight:500;color:var(--ink)"><input type="checkbox" name="agree" required> I accept the <a href="#/info">rules</a> and confirm all players are 18+ or have a parent's permission.</label>
      <div class="row" style="margin-top:14px"><button class="btn btn-lg" type="submit">Submit Wild Card entry</button></div>
    </form></div>`;
}
// Admin: edit a team's name, logo and players (normal and Wild Card teams). Same duplicate rules as registration.
let editErrors = [], editLogo = null, editFor = null;
function viewEditTeam(id) {
  const t = team(id);
  if (!t) return `${adminTabs('admin/teams')}<p>Team not found.</p>`;
  if (editFor !== id) { editFor = id; editLogo = t.logo || null; editErrors = []; }
  const back = t.entry === 'WC' ? '#/admin/wildcards' : '#/admin/teams';
  return `${adminTabs(t.entry === 'WC' ? 'admin/wildcards' : 'admin/teams')}<div class="row between"><div><a class="small" href="${back}">← Back</a><h1>Edit team</h1>
    <p class="sub">${esc(t.code || '')} · ${t.entry === 'WC' ? 'Wild Card' : 'Slot ' + (t.slotNo || '—')} · ${statusBadge(t.status)}</p></div></div>
    <div class="card glass" style="max-width:720px">
      ${editErrors.length ? `<div class="errors"><b>Not saved:</b><ul>${editErrors.map(e => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
      <form data-form="editteam" data-id="${t.id}" novalidate>
        <label>Team name *</label><input name="teamName" value="${esc(t.name)}" maxlength="30">
        ${logoField(editLogo)}
        ${t.players.map((p, i) => playerFields('p', i, p)).join('')}
        ${subFields(t)}
        <p class="small muted">Player 1 is the captain. ${Cloud.on ? 'If you change the captain email, set or email a new password below.' : ''} Every change is written in the Activity log.</p>
        <div class="row" style="margin-top:10px"><button class="btn">Save changes</button><a class="btn ghost" href="${back}">Cancel</a></div>
      </form></div>
    ${passwordCard(t)}
    ${teamResultsEditor(t)}`;
}
// Admin only: every approved result for one team, each with an ✎ edit. Points, rank, kills and Booyahs follow automatically.
function teamResultsEditor(t) {
  const rows = S.stages.flatMap(st => st.groups.filter(g => g.teamIds.includes(t.id)).flatMap(g => g.matches.filter(m => m.resultStatus === 'approved').map(m => ({ st, g, m }))));
  if (!rows.length) return '';
  return `<div class="card glass" style="max-width:720px;margin-top:14px"><h3>Match results</h3>
    <p class="small muted">Fix a position or kills here (for example after a complaint). The team's points, rank, kills and Booyahs update everywhere. ${rows.some(x => x.st.status === 'done') ? 'For stages already closed, who qualified does not change.' : ''}</p>
    <div class="tw"><table><thead><tr><th>Stage</th><th>Match</th><th>Position</th><th>Kills</th><th>Points</th><th></th></tr></thead><tbody>
    ${rows.map(({ st, g, m }) => { const r = m.results[t.id] || {}, k = 'r' + m.id; return `<tr><td>${esc(st.name)}${st.status === 'done' ? ' <span class="badge">closed</span>' : ''}</td><td>M${m.no} · ${esc(m.map)}</td><td>${r.noShow ? 'No-show' : '#' + r.place}</td><td>${r.noShow ? 0 : r.kills}</td><td><b>${r.noShow ? 0 : E.matchPoints(r.place, r.kills)}</b></td>
      <td><a class="btn small ghost" href="#/admin/match/${encodeURIComponent(m.id)}?t=${encodeURIComponent(t.id)}" title="Edit this match's points table">✎</a></td></tr>`; }).join('')}
    </tbody></table></div></div>`;
}
// One stage's card on the Stages page: its settings, buttons and groups (every button carries the stage, data-s).
function stageCard(st, p) {
    const draft = st.status === 'draft';
    const U = units(st), cap = unitSize(st);
    const groupOpts = (cur) => U.map((g, gi) => `<option value="${gi}" ${gi === cur ? 'selected' : ''} ${g.teamIds.length >= cap && gi !== cur ? 'disabled' : ''}>${gName(st, g, 1)} (${g.teamIds.length}/${cap})</option>`).join('');
    const mt = st.matchCount || (st.final ? E.FINAL_MATCHES : E.MATCHES);
    const cfg = `<form data-form="stagecfg" class="stagecfg"><input type="hidden" name="s" value="${st.index}"><div><label>Start date</label><input type="date" name="startDate" value="${esc(stageStart(st))}"></div>
      <div><label>Matches per group (MT)</label><input type="number" name="matchCount" min="1" max="30" value="${mt}" ${draft && st.kind !== 'cs' && !st.tpl ? '' : 'disabled'} ${st.tpl ? 'title="Set by the template"' : ''}></div>
      ${st.final ? `<div><label>Final mode</label><input value="${st.kind === 'cs' ? 'ClashSquad · best of ' + (st.bestOf || 1) : rushOn() ? 'Champion Rush · ' + rushTarget() + ' pts' : 'Normal'}" disabled></div>` : st.tpl ? `<div><label>Qualified teams</label><input value="${st.toNext ?? ''}" disabled title="Change it in Settings → Format"><span class="small muted">${st.kind === 'cs' ? 'the winner of each pair' : qualText(st.topN, st.extra) + ' of each group'} · change in Settings</span></div>` : `<div><label>Teams in ${esc(p[st.index + 1]?.name || 'the next stage')} (multiple of 12)</label><input type="number" name="toNext" min="12" step="12" value="${bracket().path[st.index] ?? ''}" ${st.status === 'done' ? 'disabled' : ''}>
        <span class="small muted">Top ${st.topN} of each group${st.extra ? ` + ${st.extra} best ${ordinal(st.topN + 1)} place${st.extra > 1 ? 's' : ''}` : ''}${p[st.index + 1]?.wcJoin ? ` · incl. ${p[st.index + 1].wcJoin} Wild Cards` : ''}</span></div>`}
      <button class="btn ghost small">Save stage</button>${draft ? '' : '<span class="small muted">Matches lock once the stage is published. The next stage team count can change until you approve the qualifiers.</span>'}</form>`;
    return `<div class="card"><div class="row between"><h3>${st.name} · ${st.entering} teams · ${U.length} ${st.kind === 'cs' ? 'pair' : 'group'}${U.length > 1 ? 's' : ''} · MT ${mt} · <span class="badge b-acc">${st.status}</span></h3>
      <div class="row">${draft ? `<button class="btn green" data-act="publish" data-s="${st.index}" ${st.wcTray.length ? 'disabled' : ''}>Lock & publish</button>` : ''}
      ${st.status === 'published' && !allApproved(st) ? `<button class="btn ghost" data-act="simulate" data-s="${st.index}">Simulate all results</button>` : ''}
      ${st.status === 'published' && allApproved(st) ? `<button class="btn green" data-act="qualify" data-s="${st.index}">${st.final ? 'Finish tournament' : `Approve ${st.toNext ?? ''} qualifiers (${qualText(st.topN, st.extra)}) & close stage`}</button>` : ''}
      ${st.status === 'done' && !st.final && !st.tpl ? `<button class="btn" data-act="genNext" data-s="${st.index}">Generate ${p[st.index + 1] ? p[st.index + 1].name : 'next stage'}</button>` : ''}</div></div>
      ${cfg}
      ${draft ? `<p class="small muted">Draft: every group must have exactly ${cap} teams before publishing. Publishing shows the groups and schedule to teams.${st.pools ? ' The lobbies (two groups together) are made when you publish.' : ''}</p>` : ''}
      ${st.wcTray.length ? `<div class="notice"><b>Place ${st.wcTray.length} Wild Card team${st.wcTray.length > 1 ? 's' : ''}</b> before publishing.
        <div class="tw" style="margin-top:8px"><table><tbody>${st.wcTray.map(id => `<tr><td>${tname(id)}</td><td><select data-act="placeWc" data-s="${st.index}" data-id="${id}"><option value="">Choose group…</option>${groupOpts(-1)}</select></td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="margin-top:8px"><button class="btn small" data-act="autoWc" data-s="${st.index}">Auto place (spread evenly)</button></div></div>` : ''}
    </div>
    <div class="grid g3" style="margin-top:12px">${U.map((g, gi) => draft ? `<div class="groupcard"><h3>${gName(st, g, 1)} <span class="muted small">${g.teamIds.length}/${cap}</span></h3><ol>${g.teamIds.map(id => `<li class="row between" style="display:list-item"><span>${tname(id)}</span> <select class="small" style="width:auto;padding:2px 4px;font-size:11px" data-act="move" data-s="${st.index}" data-id="${id}" data-from="${gi}">${groupOpts(gi)}</select></li>`).join('')}</ol></div>` : standingsTable(st, g)).join('')}</div>`;
}
// Templates: a row of the fixed stages; generate each one when the stages feeding it are finished.
function tplStagesBody(p) {
  const pr = params(), rows = tplRows(), sel = S.stages[Number(pr.s ?? S.stages.length - 1)];
  const badge = st => !st ? '<span class="badge">not generated</span>' : `<span class="badge ${st.status === 'done' ? 'b-ok' : st.status === 'published' ? 'b-acc' : 'b-warn'}">${st.status}</span>`;
  const next = rows.find(r => !stageByKey(r.key));
  const tabs = `<div class="tpl-tabs">${rows.map(r => { const st = stageByKey(r.key); return st ? `<a href="#/admin/stages?s=${st.index}" class="${st === sel ? 'on' : ''}">${esc(r.name)} ${badge(st)}</a>` : `<span class="off">${esc(r.name)} ${badge(st)}</span>`; }).join('')}</div>`;
  let gen = '';
  if (next) { const why = tplBlocked(next);
    gen = `<div class="card"><h3>Generate ${esc(next.name)}</h3><p>${next.entry === 'slots' ? `${approvedSlotCount()} of ${next.entering} registered teams approved` : next.entry === 'wc' ? `${unplacedWc().length} approved Wild Card teams for ${next.entering} places` : `${next.inQ} qualified teams${next.wcJoin ? ` + ${next.wcJoin} Wild Cards (${unplacedWc().length} available)` : ''}`} → ${next.kind === 'cs' ? next.units + ' ClashSquad pairs' : next.kind === 'paired' ? '3 groups of ' + next.unitSize + ' (lobbies in pairs)' : next.units + (next.units > 1 ? ' groups' : ' lobby')}.</p>
      <div class="row"><button class="btn" data-act="genTpl" data-k="${next.key}" data-mode="${next.entry === 'slots' ? 'sequential' : 'seeded'}" ${why ? 'disabled' : ''}>Generate ${esc(next.name)}</button>${next.entry === 'slots' ? `<button class="btn ghost" data-act="genTpl" data-k="${next.key}" data-mode="random" ${why ? 'disabled' : ''}>Generate random</button>` : ''}</div>
      <p class="small muted">${why ? esc(why) : next.entry === 'slots' ? 'This closes registration.' : 'Teams are seeded from the stages before.'}</p></div>`; }
  return `${tabs}${sel ? stageCard(sel, p) : ''}${gen}`;
}
function viewStages() {
  const st = curStage();
  const p = plan();
  let body = '';
  if (tplOn()) body = tplStagesBody(p);
  else if (!st) {
    const why = stage1Blocked(), n = approvedSlotCount(), slots = S.settings.slots;
    body = `<div class="card"><h3>Generate Stage 1</h3><p>${n} of ${slots} slots filled with approved teams → ${Math.floor(slots / E.GROUP_SIZE)} groups of 12.${S.teams.some(t => t.entry === 'SLOT' && t.status === 'pending') ? ' <span class="badge b-warn">Some teams are still pending</span>' : ''}</p>
      <div class="row"><button class="btn" data-act="gen1" data-mode="sequential" ${why ? 'disabled' : ''}>Generate in slot order</button><button class="btn ghost" data-act="gen1" data-mode="random" ${why ? 'disabled' : ''}>Generate random</button></div>
      <p class="small muted">${why ? esc(why) : 'This closes registration.'}</p></div>`;
  } else {
    body = stageCard(st, p);
  }
  const fmtLocked = tplOn() ? S.stages.length > 0 : S.stages.length && !S.stages.some(x => x.status === 'draft') && S.stages[S.stages.length - 1].final;
  const fmtForm = fmtLocked ? '' : `<form class="card fmt-pick" data-form="format"><div><label>Bracket format</label>${formatSelect(S.settings, 'preset')}</div>
    <button class="btn">Generate format</button><p class="small muted">Redraws the roadmap below. ${S.stages.length ? 'Applies to stages not generated yet.' : 'Fine-tune the numbers in Settings.'}</p></form>`;
  return `${adminTabs('admin/stages')}<h1>Stages & groups</h1>${fmtForm}${viewRoadmap(true)}<br>${body}
  ${S.stages.length > 1 && !tplOn() ? `<h2>Earlier stages</h2><p>${S.stages.slice(0, -1).map((s, i) => `<a href="#/leaderboard?stage=${i}">${s.name}</a> (${s.entering} → ${(s.qualified || []).length})`).join(' · ')}</p>` : ''}`;
}
// Admin: the full points table of one match, editable (opened from a complaint's Fix result or a team's ✎).
let mpErr = '';
function viewMatchPoints(id) {
  const fm = findMatch(id), pr = params();
  if (!fm) return `${adminTabs('admin/complaints')}<p>Match not found.</p>`;
  const { st, g, m } = fm, c = pr.c !== undefined ? S.complaints[Number(pr.c)] : null, focus = pr.t;
  const back = c ? '#/admin/complaints' : focus ? '#/admin/team/' + focus : '#/admin/results';
  if (!m.results) return `${adminTabs('admin/complaints')}<a class="small" href="${back}">← Back</a><h1>Match points</h1><p class="muted">This match has no results yet.</p>`;
  if (st.kind === 'cs') return `${adminTabs('admin/complaints')}<a class="small" href="${back}">← Back</a>
  <h1>${esc(st.name)} · ${esc(gName(st, g))} · Game ${m.no}</h1><p class="sub">ClashSquad: the winner is the first team to ${E.CS_ROUNDS} rounds. Correcting a game can change who wins the pair.</p>
  ${mpErr ? `<div class="errors">${esc(mpErr)}</div>` : ''}
  <form data-form="matchpoints" data-m="${m.id}"><div class="tw"><table><thead><tr><th>Team</th><th>Rounds won</th><th>Kills</th></tr></thead><tbody>
  ${g.teamIds.map(id => `<tr><td>${tname(id)}</td><td><input name="rounds_${id}" type="number" min="0" max="${E.CS_ROUNDS}" value="${m.results[id]?.rounds ?? 0}" style="width:80px"></td><td><input name="kills_${id}" type="number" min="0" max="99" value="${m.results[id]?.kills ?? 0}" style="width:80px"></td></tr>`).join('')}</tbody></table></div>
  <div class="row" style="margin-top:10px"><button class="btn">Save correction</button></div></form>`;
  const order = g.teamIds.slice().sort((a, b) => { const ra = m.results[a], rb = m.results[b]; return (ra && !ra.noShow ? ra.place : 99) - (rb && !rb.noShow ? rb.place : 99); });
  return `${adminTabs('admin/complaints')}<a class="small" href="${back}">← Back</a>
  <h1>${esc(st.name)} · ${esc(gName(st, g))} · Match ${m.no}</h1>
  <p class="sub">${esc(m.map)} · ${m.resultStatus === 'approved' ? 'Published' : m.resultStatus === 'submitted' ? 'Waiting for approval' : 'Not published'}. Change positions or kills, then save. Points, ranks, kills and Booyahs update everywhere.${st.status === 'done' ? ' This stage is closed, so who qualified does not change.' : ''}</p>
  ${c ? `<div class="card complaint open" style="margin-bottom:14px"><div class="cmp-shot">${c.shotData && /^data:image\/(png|jpeg|webp);base64,/.test(c.shotData) ? `<img src="${esc(c.shotData)}" alt="Screenshot" data-act="viewShot">` : '<div class="noshot">No screenshot</div>'}</div>
    <div class="cmp-body"><b>Complaint from ${tname(c.teamId)}</b><p>${esc(c.reason)}</p><span class="small muted">Saving asks for a reply to the team and marks the complaint as corrected.</span></div></div>` : ''}
  ${mpErr ? `<div class="errors">${esc(mpErr)}</div>` : ''}
  <form data-form="matchpoints" data-m="${esc(m.id)}" data-c="${c ? esc(pr.c) : ''}"><div class="tw"><table><thead><tr><th>Team</th><th>Position</th><th>Kills</th><th>No-show</th><th>Pos pts</th><th>Total</th></tr></thead><tbody>
  ${order.map(tid => { const r = m.results[tid] || { noShow: true }, pp = r.noShow ? 0 : (E.PLACEMENT_POINTS[r.place - 1] || 0);
    return `<tr class="${tid === focus ? 'mp-focus' : ''}"><td>${tname(tid)}</td>
    <td><select name="place_${tid}" style="width:80px"><option value="">–</option>${g.teamIds.map((_, k) => `<option ${!r.noShow && r.place === k + 1 ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></td>
    <td><input name="kills_${tid}" type="number" min="0" max="99" value="${r.noShow ? 0 : r.kills | 0}" style="width:80px"></td>
    <td><input type="checkbox" name="ns_${tid}" ${r.noShow ? 'checked' : ''}></td><td>${pp}</td><td><b>${r.noShow ? 0 : pp + (r.kills | 0) * E.POINTS_PER_KILL}</b></td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="row" style="margin-top:12px"><button class="btn">Save points table</button><a class="btn ghost" href="${back}">Cancel</a></div></form>`;
}
function viewResults() {
  const items = S.stages.flatMap(st => st.groups.flatMap(g => g.matches.filter(m => m.resultStatus === 'submitted').map(m => ({ st, g, m }))));
  return `${adminTabs('admin/results')}<div class="row between"><div><h1>Results to approve</h1><p class="sub">Check against the screenshots, then approve. Approved results appear on the leaderboard.</p></div><a class="btn" href="#/admin/ocr">Upload screenshots</a></div>
  ${items.length ? `<div class="row" style="margin-bottom:10px"><button class="btn green small" data-act="approveAllResults">Approve all ${items.length}</button></div>` : '<p class="muted">Nothing waiting.</p>'}
  <div class="grid g2">${items.map(({ st, g, m }) => `<div class="card"><h3>${st.name} · ${gName(st, g, 1)} · Match ${m.no} · ${esc(m.map)}</h3>
    <p class="small muted">Screenshots: ${m.screenshots.length ? m.screenshots.map(esc).join(', ') : 'none'}</p>
    ${st.kind === 'cs' ? csResultTable(m) : `<div class="tw"><table><thead><tr><th>Team</th><th>Pos</th><th>Kills</th><th>Pts</th></tr></thead><tbody>
    ${Object.entries(m.results).sort((a, b) => (a[1].noShow ? 99 : a[1].place) - (b[1].noShow ? 99 : b[1].place)).map(([id, r]) => `<tr><td>${tname(id)}</td><td>${r.noShow ? 'No-show' : r.place}</td><td>${r.noShow ? 0 : r.kills}</td><td>${r.noShow ? 0 : E.matchPoints(r.place, r.kills)}</td></tr>`).join('')}</tbody></table></div>`}
    <div class="row" style="margin-top:8px"><button class="btn green small" data-act="approveResult" data-m="${m.id}">Approve</button><button class="btn ghost small" data-act="returnResult" data-m="${m.id}">Send back to room creator</button></div></div>`).join('')}</div>`;
}
function approvedText(t) { return waFill('team_approved', [captainName(t), t.name, S.settings.name, t.code, t.slotNo || 'Wild Card']); }
let waFilter = 'queued', waAuto = null, waAutoLoading = false, waLogRows = null;
// A message handed to WhatsApp also marks the group invite as sent (same as the manual Send button).
function waMarkInvite(n) { if (n.type !== 'invite') return; const L = S.groupLinks[n.key.split('|').slice(2, 4).join('|')]; if (L && L.invites[n.teamId] !== 'joined') L.invites[n.teamId] = 'sent'; }
// Automatic sending through Meta's WhatsApp Cloud API (supabase/whatsapp.sql). The database sends; the token never reaches the browser.
function waAutoCard() {
  const queued = S.notifications.filter(n => n.status === 'queued');
  const opted = queued.filter(n => team(n.teamId)?.waOptIn);
  let status;
  if (!Cloud.on) status = '<span class="badge b-warn">Offline demo</span> <span class="small muted">Send automatically only marks the messages as sent here. Nothing is really sent.</span>';
  else if (!waAuto) {
    if (!waAutoLoading) { waAutoLoading = true; Cloud.waStatus().then(r => { waAuto = r; }, err => { waAuto = { error: err.message }; }).finally(() => { waAutoLoading = false; render(); }); }
    status = '<span class="small muted">Checking…</span>';
  } else if (waAuto.error) status = `<span class="badge b-bad">Not available</span> <span class="small muted">Run supabase/whatsapp.sql on the database first. (${esc(waAuto.error)})</span>`;
  else if (!waAuto.configured) status = '<span class="badge b-warn">Not set up</span> <span class="small muted">Add <b>whatsapp_token</b> and <b>whatsapp_phone_id</b> in Supabase Vault (see WHATSAPP-SETUP.md).</span>';
  else status = `<span class="badge b-ok">Ready</span> <span class="small muted">${waAuto.sentToday} of ${waAuto.cap} sent in the last 24 hours · ${waAuto.optedIn} captains opted in</span>`;
  const ready = !Cloud.on || (waAuto && waAuto.configured);
  const res = l => l.note ? `<span class="badge b-bad">Error</span> ${esc(l.note)}` : l.status ? (l.status < 300 ? '<span class="badge b-ok">Accepted</span>' : `<span class="badge b-bad">${l.status}</span>`) : '<span class="muted">Waiting…</span>';
  return `<div class="card" style="margin-bottom:14px"><div class="row between"><h3>Automatic sending · WhatsApp Cloud API</h3>${Cloud.on ? `<button class="btn ghost small" data-act="${waLogRows ? 'waLogClose' : 'waLog'}">${waLogRows ? 'Close log' : 'Delivery log'}</button>` : ''}</div>
    <p>${status}</p>
    <p class="small muted">Sends queued messages only to captains who ticked the WhatsApp box when registering: <b>${opted.length} of ${queued.length}</b> queued. Each message is written from one of the templates below. Until the new templates are approved in Meta and the database is updated, automatic sending still uses the old Team ID and update templates. Passwords are never sent on WhatsApp; they stay in the email.</p>
    <div class="row"><button class="btn small" data-act="waAuto" ${ready && opted.length ? '' : 'disabled'}>Send ${opted.length} automatically</button></div>
    ${waLogRows ? `<div class="tw" style="margin-top:10px"><table><thead><tr><th>When</th><th>Team</th><th>To</th><th>Type</th><th>Meta's answer</th></tr></thead><tbody>
      ${waLogRows.length ? waLogRows.map(l => `<tr><td class="small">${new Date(l.at).toLocaleString('en-IN')}</td><td>${tname(l.team_id)}</td><td class="small">+${esc(l.to_number)}</td><td><span class="badge">${esc(l.kind)}</span></td><td class="small">${res(l)}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">Nothing sent yet.</td></tr>'}
    </tbody></table></div>` : ''}
  </div>`;
}
// ---------- Message templates: preview with a real team, and the reminder buttons ----------
let waTplTeam = '';
// Where a team plays now: its latest stage, its group (unit), its lobby and its next match.
function waWhere(t) {
  for (let i = S.stages.length - 1; i >= 0; i--) { const st = S.stages[i]; if (st.status === 'draft') continue;
    const u = units(st).find(x => x.teamIds.includes(t.id)); if (!u) continue;
    const g = st.groups.find(x => x.teamIds.includes(t.id)) || u; const m = (g.matches || []).find(x => !mDone(x)) || (g.matches || [])[0];
    return { st, u, g, m }; }
  return null;
}
function waSample(name, t) {
  const w = waWhere(t), st = w?.st, m = w?.m, tn = S.settings.name, cap = captainName(t);
  const stage = st?.name || 'Stage 1', grp = w ? gName(st, w.u) : 'Group A', ml = w && m ? matchLabel(st, w.g, m) : 'Stage 1 · Group A · Match 1';
  const time = m?.time || '6:00 PM', map = m?.map || 'Bermuda', day = (w && m && matchDate(st, m)) || fmtDay(S.settings.startDate) || '27 Dec 2026';
  const slot = w && w.g.teamIds ? w.g.teamIds.indexOf(t.id) + 1 : (t.slotNo || 1);
  const r = w && m?.results?.[t.id], rows = w ? rowsOf(w.u) : [], row = rows.find(x => x.teamId === t.id) || { rank: 3, points: 46 };
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return ({
    team_registered: [cap, t.name, tn, t.code],
    team_approved: [cap, t.name, tn, t.code, t.slotNo || 'Wild Card'],
    tournament_reminder: [t.name, tn, fmtDay(S.settings.startDate) || '27 Dec 2026', '6:00 PM'],
    stage_group: [t.name, grp, tn + ' ' + stage, slot, day, time],
    match_reminder: [t.name, ml, time, map],
    match_room: [t.name, ml + ' (' + map + ', ' + time + ')', '48213907', 'jc2025', slot],
    match_rescheduled: [t.name, ml, day, '8:00 PM', 'server issue in the room'],
    match_cancelled: [t.name, ml, 'not enough teams checked in'],
    match_result: [t.name, ml, '#' + (r?.place || 2), r?.kills ?? 9, r ? placePts(r.place) + (r.kills || 0) : 18],
    stage_standings: [t.name, stage, row.rank, grp, row.points, 'Qualified for the next stage'],
    team_eliminated: [t.name, tn, row.rank, stage + ' · ' + grp, row.points],
    substitute_update: [t.name, t.players?.[3]?.name || 'Player 4', 'NewPlayer07', 'approved', 'none'],
    password_changed: [t.name, today],
    login_details_changed: [t.name, 'captain mobile number', today],
    next_tournament: [cap, tn, 'Justice Cup Season 3', '1 Feb 2027'],
    complaint_update: [t.name, ml, 'we checked the screenshot and corrected your kills to 9']
  })[name];
}
const WA_USE = { site: ['b-ok', 'Made by the site now'], server: ['b-acc', 'Sent by the database'], later: ['b-warn', 'Not built yet'] };
function waTemplatesCard() {
  const pool = S.teams.filter(t => t.status === 'approved');
  const t = team(waTplTeam) || pool.find(x => waWhere(x)) || pool[0] || S.teams[0];
  if (!t) return '<div class="card" style="margin-bottom:14px"><h3>Message templates</h3><p class="muted">Add a team to see the messages.</p></div>';
  const names = Object.keys(WA_TPL), approved = pool.length;
  const remind = curStage() && curStage().status === 'published' ? curStage().groups.filter(g => g.matches.some(m => !mDone(m))).length : 0;
  return `<div class="card" style="margin-bottom:14px">
    <div class="row between"><h3>Message templates · ${names.length}</h3>
      <label class="small row" style="gap:6px">See messages for <select data-act="waTplTeam">${pool.slice(0, 400).map(x => `<option value="${x.id}"${x.id === t.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></div>
    <p class="small muted">Create these in Meta (WhatsApp Manager → Message templates → Create template) with the same names, category Utility unless marked Marketing, language English. The fixed words are approved once; the highlighted parts are filled in for each team from the site's data. Below, each one is filled for <b>${esc(t.name)}</b>.</p>
    <div class="row" style="margin:6px 0 12px">
      <button class="btn small ghost" data-act="waRemindStart" ${approved ? '' : 'disabled'}>Queue tournament reminder (${approved} teams)</button>
      <button class="btn small ghost" data-act="waRemindMatch" ${remind ? '' : 'disabled'}>Queue match reminders · next match of ${remind} groups</button>
    </div>
    <div class="wa-grid">${names.map((n, i) => { const T = WA_TPL[n], p = waSample(n, t), u = WA_USE[T.use];
      const filled = esc(T.body).replace(/\{\{(\d+)\}\}/g, (_, k) => `<b class="wa-val">${esc(waVal(p[k - 1]))}</b>`);
      return `<div class="wa-card">
        <div class="row between" style="gap:6px"><code class="wa-name">${i + 1}. ${n}</code><span><span class="badge${T.cat === 'Marketing' ? ' b-warn' : ''}">${T.cat}</span> <span class="badge ${u[0]}">${u[1]}</span></span></div>
        <div class="small muted wa-when">${esc(T.when)}</div>
        <div class="wa-phone"><div class="wa-bubble">${filled}<div class="wa-foot">Don Justice Esports</div></div>${T.btn ? `<div class="wa-btn">↗ ${esc(T.btn)}</div>` : ''}</div>
        <details class="small"><summary>Text for Meta</summary>
          <div class="muted" style="margin-top:6px">Name <b>${n}</b> · Category <b>${T.cat}</b> · Language <b>English</b></div>
          <pre class="wa-raw">${esc(T.body)}</pre>
          <div class="muted">Samples: ${p.map((v, k) => `{{${k + 1}}} ${esc(waVal(v))}`).join(' · ')}</div>
          <div class="muted" style="margin-top:4px">Footer: Don Justice Esports${T.btn ? ` · Button: Visit website · “${esc(T.btn)}” · ${esc(T.url ? WA_LINK.replace('#/my-team', T.url) : T.btn === 'View standings' ? WA_LINK.replace('my-team', 'leaderboard') : T.btn === 'Register now' ? WA_LINK.replace('#/my-team', '#/register') : WA_LINK)}` : ''}</div>
          <div style="margin-top:8px"><b>Backup wording</b> <span class="muted">(only if Meta rejects the one above)</span></div><pre class="wa-raw">${esc(T.alt)}</pre></details>
      </div>`; }).join('')}</div>
  </div>`;
}
function viewWhatsapp() {
  const st = curStage();
  const counts = s => S.notifications.filter(n => n.status === s).length;
  const list = S.notifications.filter(n => waFilter === 'all' || n.status === waFilter).slice(0, 100);
  const groups = st && st.status !== 'draft' ? st.groups : [];
  const inv = (g, id) => (S.groupLinks[linkKey(st, g)]?.invites || {})[id] || 'pending';
  const invBadge = v => `<span class="badge ${{ joined: 'b-ok', sent: 'b-acc', failed: 'b-bad' }[v] || 'b-warn'}">${v}</span>`;
  return `${adminTabs('admin/whatsapp')}<h1>WhatsApp</h1>
  <p class="sub">Important updates go to each captain one by one and are also shown on their My Team page.${S.settings.notifyPaused ? ' <span class="badge b-bad">Messages paused</span>' : ''}</p>
  ${waAutoCard()}
  ${waTemplatesCard()}
  <div class="notice small"><b>Send</b> opens WhatsApp with the message ready for that captain, to send by hand. Use it for captains who did not opt in, or when automatic sending is not set up.</div>
  <h2>Captain messages</h2>
  <div class="tabs">${['queued', 'sent', 'failed', 'all'].map(f => `<a href="#" data-act="waFilter" data-f="${f}" class="${f === waFilter ? 'on' : ''}">${f} (${f === 'all' ? S.notifications.length : counts(f)})</a>`).join('')}</div>
  ${waFilter === 'queued' && counts('queued') ? `<div class="row" style="margin-bottom:10px"><button class="btn ghost small" data-act="waMarkAll">Mark all queued as sent (sent through a provider)</button></div>` : ''}
  ${list.length ? `<div class="tw"><table><thead><tr><th>Team</th><th>Captain</th><th>Type</th><th>Message (preview)</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(n => { const t = team(n.teamId); return `<tr><td>${tname(n.teamId)}</td><td class="small">${esc(t?.captainMobile || '')}${t?.waOptIn ? ' <span class="badge b-ok" title="Captain opted in to WhatsApp">opt-in</span>' : ''}</td><td><span class="badge" title="Template in Meta">${esc(waTplOfType(n.type) || n.type)}</span></td><td class="small" style="white-space:pre-line;max-width:380px">${esc(n.text)}</td><td>${n.status === 'sent' ? '<span class="badge b-ok">sent</span>' : n.status === 'failed' ? '<span class="badge b-bad">failed</span>' : '<span class="badge b-warn">queued</span>'}</td>
    <td><div class="row">${t?.captainMobile ? `<a class="btn small" target="_blank" rel="noopener" href="${waUrl(t.captainMobile, n.text)}" data-act="waSend" data-id="${n.id}">${n.status === 'sent' ? 'Resend' : 'Send'}</a>` : ''}${n.status === 'failed' && t?.waOptIn ? `<button class="btn small ghost" data-act="waAuto" data-id="${n.id}">Retry automatically</button>` : ''}${n.status !== 'failed' ? `<button class="btn small ghost" data-act="waFail" data-id="${n.id}">Failed</button>` : ''}</div></td></tr>`; }).join('')}
  </tbody></table></div>` : '<p class="muted">No messages here.</p>'}
  <p class="small muted">If a message fails, it is still on the team's My Team page. Follow up with the captain by phone.</p>`;
}
function viewComplaints() {
  const open = S.complaints.filter(c => c.status === 'open').length;
  return `${adminTabs('admin/complaints')}<div class="row between"><h1>Complaints</h1>${Cloud.on ? '<button class="btn ghost small" data-act="reloadAll">Refresh</button>' : ''}</div><p class="sub">${open} open · check the screenshot, then keep the result or fix it. Fixing updates the team's points, rank and kills straight away.</p>
  ${S.complaints.length ? S.complaints.map((c, i) => { const fm = c.matchId ? findMatch(c.matchId) : null; const r = fm?.m.results?.[c.teamId];
    return `<div class="card complaint${c.status === 'open' ? ' open' : ''}">
      <div class="cmp-shot">${c.shotData && /^data:image\/(png|jpeg|webp);base64,/.test(c.shotData) ? `<img src="${esc(c.shotData)}" alt="Screenshot from ${esc(team(c.teamId)?.name || 'team')}" data-act="viewShot">` : `<div class="noshot">No screenshot${c.shot ? '<br><span class="small">' + esc(c.shot) + ' (name only)</span>' : ''}</div>`}</div>
      <div class="cmp-body"><div class="row between"><div>${tname(c.teamId)} <span class="muted small">· ${esc(c.matchLabel)} · ${new Date(c.at).toLocaleString('en-IN')}</span></div>${statusBadge(c.status)}</div>
        <p class="cmp-reason">“${esc(c.reason)}”</p>
        <div class="small muted">Result on record: <b style="color:var(--ink)">${fm ? resultText(r) : 'match not found'}</b></div>
        ${c.answer ? `<div class="small" style="margin-top:6px">Reply sent: ${esc(c.answer)}</div>` : ''}
        ${c.status === 'open' ? `<div class="row" style="margin-top:10px"><button class="btn small green" data-act="resolve" data-i="${i}" data-v="kept">Keep result</button>${fm?.m.results ? `<a class="btn small" href="#/admin/match/${encodeURIComponent(fm.m.id)}?t=${encodeURIComponent(c.teamId)}&c=${i}">✎ Fix result</a>` : ''}</div>` : ''}
      </div></div>`; }).join('') : '<p class="muted">No complaints.</p>'}`;
}
function viewLog() {
  return `${adminTabs('admin/log')}<h1>Log</h1><div class="tw"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead><tbody>
  ${S.log.slice(0, 200).map(l => `<tr><td class="small">${new Date(l.at).toLocaleString('en-IN')}</td><td>${esc(l.who)}</td><td>${esc(l.action)}</td><td class="small">${esc(l.what)}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- room creator ----------
let roomErr = '';
function viewRoom() {
  const live = liveStages();
  const tabs = session.role === 'admin' ? adminTabs('room') : '';
  if (!live.length) return `${tabs}<h1>Room panel</h1><p class="muted">No published stage with matches right now.</p>`;
  const pr = params();
  // Every published stage (two paths can run at the same time in a roadmap template).
  const all = live.flatMap(s2 => s2.groups.flatMap((g, gi) => g.matches.map(m => ({ st: s2, g, gi, m }))));
  const queue = all.filter(x => !mDone(x.m));
  const sel = all.find(x => x.m.id === pr.m) || queue[0];
  if (!sel) return `${tabs}<h1>Room panel</h1><p class="muted">All ${live.map(x => x.name).join(', ')} matches have approved results.</p>`;
  const { st, g, m } = sel, cs = st.kind === 'cs';
  const editing = m.status === 'completed' && m.resultStatus === 'none';
  return `${tabs}<h1>Room panel</h1><p class="sub">${live.map(x => x.name).join(' · ')} · ${queue.length} matches left</p>
  <div class="grid g3"><div class="card" style="max-height:540px;overflow:auto"><h3>Match queue</h3>
    ${queue.slice(0, 80).map(x => `<a href="#/room?m=${x.m.id}" class="row between" style="text-decoration:none;padding:6px 8px;border-radius:8px;${x.m.id === m.id ? 'background:var(--panel2)' : ''}"><span>${live.length > 1 ? `<span class="muted small">${esc(x.st.name)}</span> ` : ''}${x.g.name ? esc(x.g.name) : x.st.final ? gName(x.st, x.g, 1) : 'G' + GL(x.g.label)} · ${x.st.kind === 'cs' ? 'Game' : 'M'}${x.m.no} <span class="muted small">${matchDate(x.st, x.m)} ${x.m.time}</span></span>${matchBadge(x.m)}</a>`).join('')}
  </div>
  <div class="card" style="grid-column:span 2"><div class="row between"><h3>${gName(st, g)} · Match ${m.no} · ${esc(m.map)} · ${matchDate(st, m)}, ${m.time}</h3>${matchBadge(m)}</div>
    ${roomErr ? `<div class="errors">${esc(roomErr)}</div>` : ''}
    <div class="row" style="margin:6px 0 12px">
      ${m.status === 'scheduled' ? `<button class="btn" data-act="mstatus" data-m="${m.id}" data-s="checkin">Open check-in</button>` : ''}
      ${m.status === 'checkin' ? `<form data-form="room" data-m="${m.id}" class="row"><input name="roomId" placeholder="Room ID" style="width:140px" required><input name="roomPass" placeholder="Password" style="width:120px" required><button class="btn">Release room to teams</button>${prevRoom(g, m) ? `<button type="button" class="btn ghost small" data-act="sameRoom" data-m="${m.id}">Use same room as Match ${prevRoom(g, m).no}</button>` : ''}</form>` : ''}
      ${m.status === 'room' ? `<span class="small">Room <b>${esc(m.roomId)}</b> / <b>${esc(m.roomPass)}</b> released</span><button class="btn" data-act="mstatus" data-m="${m.id}" data-s="live">Mark LIVE</button>` : ''}
      ${m.status === 'live' ? `<button class="btn" data-act="mstatus" data-m="${m.id}" data-s="completed">Mark completed</button>` : ''}
      ${m.status !== 'completed' && m.status !== 'scheduled' ? `<button class="btn ghost small" data-act="checkinAll" data-m="${m.id}">Demo: check in all teams</button>` : ''}
    </div>
    ${editing && cs ? `<form data-form="results" data-m="${m.id}"><p class="small muted">ClashSquad game: the winner is the first team to ${E.CS_ROUNDS} rounds.</p><div class="tw"><table><thead><tr><th>Team</th><th>Checked in</th><th>Rounds won</th><th>Kills</th></tr></thead><tbody>
      ${g.teamIds.map(id => `<tr><td>${tname(id)}</td><td>${m.checkins.includes(id) ? '✅' : '—'}</td><td><input name="rounds_${id}" type="number" min="0" max="${E.CS_ROUNDS}" value="0" style="width:80px"></td><td><input name="kills_${id}" type="number" min="0" max="99" value="0" style="width:80px"></td></tr>`).join('')}</tbody></table></div>
      <label>Screenshots (required)</label><input type="file" name="shots" accept="image/*" multiple>
      <div class="row" style="margin-top:10px"><button class="btn">${session.role === 'admin' ? 'Publish result' : 'Submit result to admin'}</button><button type="button" class="btn ghost" data-act="randomFill" data-m="${m.id}">Demo: random fill</button></div></form>`
      : editing ? `<form data-form="results" data-m="${m.id}"><div class="tw"><table><thead><tr><th>Slot</th><th>Team</th><th>Checked in</th><th>Position</th><th>Kills</th><th>No-show</th></tr></thead><tbody>
      ${g.teamIds.map((id, i) => `<tr><td>${i + 1}</td><td>${tname(id)}</td><td>${m.checkins.includes(id) ? '✅' : '—'}</td>
      <td><select name="place_${id}" style="width:80px"><option value="">–</option>${g.teamIds.map((_, k) => `<option>${k + 1}</option>`).join('')}</select></td>
      <td><input name="kills_${id}" type="number" min="0" max="99" value="0" style="width:80px"></td><td><input type="checkbox" name="ns_${id}" ${m.checkins.includes(id) ? '' : 'checked'}></td></tr>`).join('')}</tbody></table></div>
      <label>Screenshots (required)</label><input type="file" name="shots" accept="image/*" multiple>
      <div class="row" style="margin-top:10px"><button class="btn">${session.role === 'admin' ? 'Publish results' : 'Submit results to admin'}</button><button type="button" class="btn ghost" data-act="randomFill" data-m="${m.id}">Demo: random fill</button></div></form>`
      : `<div class="tw"><table><thead><tr><th>Slot</th><th>Team</th><th>Checked in</th>${m.results ? '<th>Pos</th><th>Kills</th>' : ''}</tr></thead><tbody>
      ${g.teamIds.map((id, i) => `<tr><td>${i + 1}</td><td>${tname(id)}</td><td>${m.checkins.includes(id) ? '✅' : '—'}</td>${m.results ? `<td>${cs ? (m.results[id]?.rounds ?? '') + ' rounds' : m.results[id]?.noShow ? 'No-show' : m.results[id]?.place}</td><td>${m.results[id]?.kills ?? ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>`}
  </div></div>`;
}
// The last earlier match of this group that had a room (for "use the same room").
const prevRoom = (g, m) => g.matches.filter(x => x.no < m.no && x.roomId).pop();
function findMatch(id) { for (const st of S.stages) for (const g of st.groups) for (const m of g.matches) if (m.id === id) return { st, g, m }; return null; }
function randomResults(teamIds, checkins) {
  const order = E.shuffle(teamIds), res = {};
  order.forEach((id, i) => { res[id] = { place: i + 1, kills: Math.max(0, Math.round((12 - i) * Math.random() * 1.4)) }; });
  return res;
}

// ---------- router ----------
function params() { const q = location.hash.split('?')[1] || ''; return Object.fromEntries(new URLSearchParams(q)); }
function route() { return (location.hash.replace(/^#\/?/, '').split('?')[0]) || ''; }
function render() {
  const r = route();
  document.getElementById('brandName').textContent = S.settings.name;
  { const b = document.querySelector('.top .brand'), cur = b.querySelector('.logo'); const want = logoOk() ? S.settings.logo : ''; if ((cur.getAttribute('src') || '') !== want) cur.outerHTML = tlogo('logo'); }
  document.getElementById('modeNote').textContent = Cloud.on ? 'Live' : 'Offline demo (data saved in this browser)';
  if (Cloud.on) session.role = Cloud.role;
  document.querySelectorAll('.mainnav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#/' + r.split('/')[0]));
  { const k = r.split('/')[0] || 'overview'; document.querySelectorAll('.rail a').forEach(a => a.classList.toggle('on', a.dataset.r === k));
    const reg = document.querySelector('.rail-reg'); if (reg) reg.hidden = !!S.stages.length || !S.settings.regOpen;
    // My Team: only for the person whose team registered or logged in on this browser; hidden for everyone else,
    // and for everyone when the tournament has no teams (e.g. after "Reset everything").
    const mt = document.querySelector('.rail a[data-r="my-team"]'); if (mt) mt.hidden = !(hasTeam() && S.teams.length) && k !== 'my-team';
    const names = { register: 'Register', overview: 'Overview', groups: 'Group Stage', schedule: 'Matches', leaderboard: 'Standings', bracket: 'Bracket', info: 'Rules', 'my-team': 'My Team', staff: 'Staff login', registered: 'Registered', wildcard: 'Wild Card invite', match: 'Match result', room: 'Room panel' };
    const tt = document.getElementById('topTitle'); if (tt) tt.textContent = k.startsWith('admin') || session.role === 'admin' && r.startsWith('admin') ? 'Admin' : (names[k] ?? 'Tournament'); }
  if (Cloud.on && Cloud.recovery) { app.innerHTML = viewStaffNewPassword(); return; }
  const staffOnly = r.startsWith('admin') || r === 'room';
  if (staffOnly && !session.role) { app.innerHTML = viewStaff(); return; }
  if (r.startsWith('admin') && session.role !== 'admin') { app.innerHTML = `<p>Admins only.</p>${viewStaff()}`; return; }
  const views = { register: viewRegister, 'my-team': () => session.teamCode ? viewTeamDash() : viewMyTeamLogin(), groups: viewGroups, schedule: viewSchedule, leaderboard: viewLeaderboard,
    bracket: viewBracket, info: viewInfo, staff: viewStaff, admin: viewAdmin, 'admin/settings': viewSettings, 'admin/teams': viewTeams, 'admin/wildcards': viewWildcards,
    'admin/stages': viewStages, 'admin/results': viewResults, 'admin/ocr': viewOcr, 'admin/complaints': viewComplaints, 'admin/log': viewLog, 'admin/whatsapp': viewWhatsapp, 'admin/ads': viewAds, room: viewRoom };
  views.overview = viewOverview;
  views.bracket = viewBracketTeams;
  const pub = ['', 'overview', 'register', 'groups', 'schedule', 'leaderboard', 'bracket', 'info'];
  const key = r === '' ? 'overview' : r;   // the landing page: header + overview; the form opens from "Register now"
  if (r.startsWith('registered/')) app.innerHTML = viewRegistered(r.split('/')[1]);
  else if (r.startsWith('wildcard/')) app.innerHTML = viewWcInvite(r.split('/')[1]);
  else if (r.startsWith('match/')) app.innerHTML = hero('schedule') + viewMatchResult(decodeURIComponent(r.split('/')[1]));
  else if (r.startsWith('admin/team/')) app.innerHTML = adminShell('admin/teams', viewEditTeam(r.split('/')[2]));
  else if (r.startsWith('admin/match/')) app.innerHTML = adminShell('admin/complaints', viewMatchPoints(decodeURIComponent(r.split('/')[2])));
  else {
    const html = (pub.includes(key) ? hero(key) : '') + (key === 'overview' ? adsBanner() : '') + `<div class="page-body">${(views[key] || viewOverview)()}</div>`;
    const shell = session.role === 'admin' && (key.startsWith('admin') || key === 'room');
    app.innerHTML = shell ? adminShell(key, html) : html;
  }
  // Wild Card route: bring the joining stage into view on narrow screens.
  const rs = document.querySelector('.rt-scroll'), rw = rs && rs.querySelector('.rt-wcbox');
  if (rw && rs.scrollWidth > rs.clientWidth) requestAnimationFrame(() => { rs.scrollLeft = rw.offsetLeft - rs.clientWidth / 2 + rw.offsetWidth / 2; });
  if (document.querySelector('.lx-lines')) { requestAnimationFrame(() => { const sc = document.querySelector('.lx-scroll'); if (sc) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2; drawBracketLines(); }); document.fonts?.ready.then(() => requestAnimationFrame(drawBracketLines)); }
  document.body.classList.toggle('is-admin', session.role === 'admin' && (r.startsWith('admin') || r.split('?')[0] === 'room'));
}
window.addEventListener('hashchange', () => { roomErr = ''; pwResult = null; mpErr = ''; render(); window.scrollTo(0, 0); });

// ---------- events ----------
document.addEventListener('submit', e => {
  const f = e.target, kind = f.dataset.form; if (!kind) return;
  e.preventDefault();
  const fd = new FormData(f);
  if (kind === 'register') return submitRegister(f);
  if (kind === 'teamlogin' && Cloud.on) {
    const btn = f.querySelector('button'); btn.disabled = true;
    Cloud.teamLogin(String(fd.get('email')), String(fd.get('password'))).then(ok => { loginError = ok ? '' : 'Could not open your team. Try again.'; if (ok) { session.myTeam = session.teamCode; save(); } render(); }, err => { loginError = err.message; render(); });
    return;
  }
  if (kind === 'forgot') {
    Cloud.resetPassword(String(fd.get('email'))).then(m => { resetMsg = m; render(); }, err => { resetMsg = err.message; render(); });
    return;
  }
  if (kind === 'staffpw') {
    const pw = String(fd.get('pw') || '');
    staffPwErr = pw.length < 8 || pw.length > 72 ? 'Use 8 to 72 characters.' : pw !== String(fd.get('pw2') || '') ? 'The two passwords are not the same.' : '';
    if (staffPwErr) { render(); return; }
    f.querySelector('button').disabled = true;
    Cloud.staffNewPassword(pw).then(r => { staffPwErr = ''; session.role = r; save();
      history.replaceState(null, '', location.pathname + '#/' + (r === 'admin' ? 'admin' : r === 'room' ? 'room' : 'staff'));
      toast('Password saved. Other devices are signed out.'); render(); }, err => { staffPwErr = err.message; render(); });
    return;
  }
  if (kind === 'staffforgot') {
    f.querySelector('button').disabled = true;
    Cloud.staffForgot(String(fd.get('email') || '')).then(() => { staffForgotMsg = 'If this email is a staff login, a reset link is on its way. Check spam too.'; render(); },
      err => { staffForgotMsg = err.message; render(); });
    return;
  }
  if (kind === 'stafflogin') {
    Cloud.signIn(String(fd.get('email')), String(fd.get('password'))).then(r => { staffErr = ''; session.role = r; save(); location.hash = r === 'admin' ? '#/admin' : '#/room'; render(); }, err => { staffErr = err.message; render(); });
    return;
  }
  if (kind === 'teamlogin') {   // offline demo: same rules as the online login
    const v = String(fd.get('email') || '').trim(), pw = String(fd.get('password') || ''), code = normCode(v);
    const t = S.teams.find(x => x.status !== 'rejected' && x.status !== 'withdrawn' && (code ? x.code === code : (x.players[0]?.email || '').toLowerCase() === v.toLowerCase()));
    const ok = t && (t.pass ? t.pass === pw : pw === t.captainMobile);   // sample teams: the captain mobile is the first password
    if (!ok) { loginError = 'Email, Team ID or password is wrong.'; render(); return; }
    if (!t.pass) demoSetPass(t, pw, 'email');
    loginError = ''; session.teamCode = t.code; session.myTeam = t.code; session.mustChange = !!t.mustChange; save(); render(); return;
  }
  if (kind === 'teampw') {
    const pw = String(fd.get('pw') || ''), t = S.teams.find(x => x.code === session.teamCode);
    pwErr = pw.length < 6 || pw.length > 40 ? 'The password must be 6 to 40 characters.' : /\s/.test(pw) ? 'The password cannot contain spaces.' : pw !== String(fd.get('pw2') || '') ? 'The two passwords are not the same.' : '';
    if (pwErr || !t) { render(); return; }
    if (Cloud.on) { const btn = f.querySelector('button'); btn.disabled = true;
      Cloud.changePassword(pw).then(() => { toast('Password saved'); render(); }, err => { pwErr = err.message; render(); }); return; }
    demoSetPass(t, pw, 'team'); session.mustChange = false; log('Team set a new password', t.code + ' ' + t.name); save(); toast('Password saved'); render(); return;
  }
  if (kind === 'teamsquad') {
    const t = S.teams.find(x => x.code === session.teamCode); if (!t) return;
    const data = readTeamForm(f), squad = { name: t.name, players: data.players, subs: data.subs || [] };
    squadDraft = squad;
    squadErrors = t.status === 'pending' || t.status === 'waitlist' ? newTeamErrors(t, squad, []) : ['Your team is already approved. Ask for a substitute instead.'];
    if (squadErrors.length) { render(); window.scrollTo(0, 0); return; }
    if (Cloud.on) { const btn = f.querySelector('button'); btn.disabled = true;
      Cloud.updateSquad({ players: squad.players, subs: squad.subs }).then(() => { squadEdit = false; squadDraft = null; toast('Players saved'); render(); }, err => { squadErrors = [err.message]; render(); }); return; }
    t.players = squad.players; t.subs = squad.subs; t.captainMobile = squad.players[0].mobile;
    squadEdit = false; squadDraft = null; log('Team updated its players', t.code + ' ' + t.name); save(); toast('Players saved'); render(); return;
  }
  if (kind === 'subreq') {
    const t = S.teams.find(x => x.code === session.teamCode); if (!t) return;
    const out = Number(fd.get('out')), player = readPlayer(fd, 'n0'), reason = String(fd.get('reason') || '').trim();
    const next = { name: t.name, players: t.players.map((p, i) => i === out - 1 ? player : p), subs: (t.subs || []).filter(x => x.uid !== player.uid) };
    subErrors = newTeamErrors(t, next, []).map(e => e.replace('Player ' + out + ':', 'New player:'));
    if (!(out >= 1 && out <= 4)) subErrors.unshift('Choose the player who leaves');
    if ((S.subRequests || []).filter(r => r.teamId === t.id && r.status === 'open').length >= 3) subErrors.unshift('You already have 3 open requests. Wait for the organiser.');
    if (subErrors.length) { rerenderKeeping(f); return; }
    if (Cloud.on) { const btn = f.querySelector('button'); btn.disabled = true;
      Cloud.requestSub(out, player, reason).then(() => { toast('Request sent to the organiser'); render(); }, err => { subErrors = [err.message]; rerenderKeeping(f); }); return; }
    S.subRequests.unshift({ id: Date.now(), teamId: t.id, out, player, reason, status: 'open', answer: '', at: new Date().toISOString() });
    log('Substitute requested', `${t.code} ${t.name}: player ${out} → ${player.name}`); save(); toast('Request sent to the organiser'); render(); return;
  }
  if (kind === 'complaint') {
    const fm = findMatch(fd.get('match')), file = fd.get('shot'), btn = f.querySelector('button');
    if (!file || !file.size) { toast('Please add a screenshot of the result'); return; }
    btn.disabled = true;
    readShot(file).then(shotData => {
      if (Cloud.on) return Cloud.complain(fd.get('match'), fm.st.name + ' · Match ' + fm.m.no, String(fd.get('reason')), file?.name || '', shotData || '')
        .then(() => Cloud.refreshTeam()).then(() => { toast('Complaint sent'); render(); });
      S.complaints.unshift({ teamId: fd.get('team'), matchId: fd.get('match'), matchLabel: fm.st.name + ' · Match ' + fm.m.no, reason: String(fd.get('reason')), shot: file?.name || '', shotData, status: 'open', at: new Date().toISOString() });
      log('Complaint raised', team(fd.get('team')).name); save(); toast('Complaint sent'); render();
    }).catch(err => { btn.disabled = false; toast(err.message); });
    return;
  }
  if (kind === 'matchpoints') {
    const fm = findMatch(f.dataset.m); if (!fm || !fm.m.results) { toast('Match result not found'); return; }
    const { st, g, m } = fm, res = {}, used = new Set(); mpErr = '';
    if (st.kind === 'cs') {
      g.teamIds.forEach(id => { res[id] = { rounds: Math.floor(Number(fd.get('rounds_' + id))), kills: Math.max(0, Math.floor(Number(fd.get('kills_' + id)) || 0)) }; });
      const chk = E.csGame(res, g.teamIds); if (chk.errors.length) { mpErr = chk.errors[0]; render(); return; }
      const before = E.csGame(m.results, g.teamIds).winner; m.results = res; csSettle(st, g);
      log('Result corrected', `${st.name} ${gName(st, g)} Game ${m.no}: winner ${team(before)?.name || '-'} → ${team(chk.winner).name}`); openFix = null; save(); toast('Game corrected'); render(); return;
    }
    for (const id of g.teamIds) {
      const ns = !!fd.get('ns_' + id), place = Number(fd.get('place_' + id)), kills = Math.max(0, Number(fd.get('kills_' + id)) || 0);
      if (ns) { res[id] = { noShow: true, place: null, kills: 0 }; continue; }
      if (!place) { mpErr = 'Choose a position for ' + team(id).name + ' or tick No-show.'; break; }
      if (used.has(place)) { mpErr = 'Position ' + place + ' is used twice.'; break; }
      used.add(place); res[id] = { place, kills };
    }
    if (mpErr) { render(); return; }
    const changed = g.teamIds.filter(id => JSON.stringify(m.results[id] || null) !== JSON.stringify(res[id]));
    if (!changed.length) { toast('Nothing changed'); return; }
    const what = changed.map(id => `${team(id)?.name}: ${resultText(m.results[id])} → ${resultText(res[id])}`).join('; ');
    const ci = f.dataset.c;
    if (ci !== undefined && ci !== '') {
      const c = S.complaints[Number(ci)], mine = res[c.teamId];
      const ans = askText(f, 'Reply to the team:', `Result corrected: ${resultText(mine)} (was ${resultText(m.results[c.teamId])}).`); if (ans === null) return;
      c.status = 'corrected'; c.answer = ans; notifyT(c.teamId, c.matchId + '|' + Date.now(), 'complaint_update', [team(c.teamId)?.name, c.matchLabel, ans]);
    }
    m.results = res;
    log('Points table corrected', `${st.name} M${m.no} · ${what}`); save(); toast('Points table saved'); if (ci !== undefined && ci !== '') location.hash = '#/admin/complaints'; else render(); return;
  }
  if (kind === 'fixresult') {
    const fm = findMatch(f.dataset.m); if (!fm || !fm.m.results) { toast('Match result not found'); return; }
    const teamId = f.dataset.t, ns = !!fd.get('ns'), place = Number(fd.get('place')), kills = Number(fd.get('kills')) || 0;
    const { before, after } = changeResult(fm.m, fm.g, teamId, place, kills, ns);
    const what = `${team(teamId)?.name}: ${fm.st.name} M${fm.m.no} ${resultText(before)} → ${resultText(after)}`;
    if (f.dataset.c !== undefined && f.dataset.c !== '') {
      const c = S.complaints[Number(f.dataset.c)];
      const ans = askText(f, 'Reply to the team:', `Result corrected: ${resultText(after)} (was ${resultText(before)}).`); if (ans === null) { Object.assign(fm.m.results[teamId], before); return; }
      c.status = 'corrected'; c.answer = ans; notifyT(teamId, c.matchId + '|' + Date.now(), 'complaint_update', [team(teamId)?.name, c.matchLabel, ans]);
    }
    log('Result corrected', what); openFix = null; save(); toast('Result updated'); render(); return;
  }
  if (kind === 'stagecfg') {
    const st = fd.get('s') !== null && S.stages[Number(fd.get('s'))] ? S.stages[Number(fd.get('s'))] : curStage(); if (!st) return;
    // A new team count for the next stage: the stages after it are re-worked, and nothing is saved if it doesn't give full groups of 12.
    if (!tplOn() && st.status !== 'done' && !st.final && fd.get('toNext') !== null) {
      const v = Math.floor(Number(fd.get('toNext'))), b = bracket();
      if (v !== b.path[st.index]) {
        const path = b.path.slice(); path[st.index] = v;
        const t = tidyPath(S.settings.slots, Number(S.settings.wildCards) || 0, path, b.wcStage, st.index);
        const probs = formatProblems({ path: t.path, wcStage: t.wcStage });
        if (probs.length) { toast(`Not saved: ${probs[0]}`); render(); return; }
        S.settings.path = t.path; S.settings.wcStage = t.wcStage; syncTargets();
        log('Stage team counts changed', pathText());
      }
    }
    const d = String(fd.get('startDate') || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) st.startDate = d;
    if (st.status === 'draft') { const mc = Math.floor(Number(fd.get('matchCount')));
      if (mc >= 1 && mc <= 30 && st.kind !== 'cs' && !st.tpl) { st.matchCount = mc; if (tplOn() && st.tpl) { S.settings.tplCounts = { ...(S.settings.tplCounts || {}), [st.tpl]: { ...((S.settings.tplCounts || {})[st.tpl] || {}), matches: mc } }; } else { const m = stageMatches(); m[st.index] = mc; S.settings.stageMatches = m; } } }   // keep Settings in step
    log('Stage settings changed', `${st.name}: starts ${st.startDate || '-'}, MT ${st.matchCount || '-'}${st.final ? '' : ', ' + (st.toNext ?? '-') + ' go through'}`); save(); toast('Stage saved'); render(); return;
  }
  if (kind === 'format') {
    const pk = String(fd.get('preset') || '');
    if (pk.startsWith('tpl:') || tplOn()) {
      if (S.stages.length) { toast('The format can only change before the first stage is generated'); render(); return; }
      if (pk.startsWith('tpl:')) { applyTemplate(pk.slice(4), {}); log('Bracket format changed', pathText()); save(); toast('Template chosen: set the team numbers in Settings'); render(); return; }
      var tplBackup = JSON.stringify(S.settings);
      delete S.settings.template; delete S.settings.tplCounts;
      // Template Wild Card places can be any number; the other formats need a multiple of 12.
      const wcN = Number(S.settings.wildCards) || 0; if (wcN % E.GROUP_SIZE) S.settings.wildCards = Math.ceil(wcN / E.GROUP_SIZE) * E.GROUP_SIZE;
      if (!E.slotsOk(S.settings.slots)) S.settings.slots = Math.max(24, Math.round(S.settings.slots / E.GROUP_SIZE) * E.GROUP_SIZE);
      delete S.settings.path; delete S.settings.wcStage;
    }
    const f = FORMATS[fd.get('preset')];
    if (f) {
      // Fill the stage team counts from this format; stages that already exist keep theirs.
      const s = S.settings, wc = Number(s.wildCards) || 0, keep = bracket().path.slice(0, lockedPathCount());
      const t = keep.length ? E.suggestPath(s.slots, wc, f.stage1Top, f.laterTop, { path: keep, wcStage: bracket().wcStage }) : E.suggestPath(s.slots, wc, f.stage1Top, f.laterTop);
      const probs = formatProblems({ path: t.path, wcStage: t.wcStage });
      if (probs.length) { if (typeof tplBackup !== 'undefined' && tplBackup) S.settings = JSON.parse(tplBackup); toast(`Not changed: ${probs[0]}. Set the team counts in Settings.`); render(); return; }
      const old = stageMatches(), n = t.path.length + 1, fixed = i => S.stages[i] && S.stages[i].status !== 'draft';
      FORMAT_KEYS.forEach(k => { s[k] = f[k]; }); s.path = t.path; s.wcStage = t.wcStage;
      s.stageMatches = Array.from({ length: n }, (_, i) => fixed(i) ? S.stages[i].matchCount || old[i] : i === n - 1 ? f.finalMatches : f.matchesPerStage);
      S.stages.forEach(st => { if (st.status === 'draft') st.matchCount = s.stageMatches[st.index]; }); syncTargets();
      log('Bracket format changed', f.label + ': ' + pathText()); save(); toast('Format generated');
    }
    else toast('Custom format: set the team counts in Settings');
    render(); return;
  }
  if (kind === 'settings' && String(fd.get('preset') || '').startsWith('tpl:')) {
    const key = String(fd.get('preset')).slice(4), tpl = E.TEMPLATES[key];
    const showErr = html => { const box = document.getElementById('setErr'); if (box) { box.innerHTML = `<div class="notice" style="border-color:var(--ff-red);margin-top:12px">${html}</div>`; box.scrollIntoView({ block: 'center' }); } toast('Not saved: see the message in red'); };
    if (!tpl) return;
    if (S.stages.length && S.settings.template !== key) { showErr('<b>The format can only change before the first stage is generated.</b>'); return; }
    const counts = readTplCounts(f, tpl), errs = E.checkTemplate(tpl, counts, tplLockedKeys(), tplDoneKeys());
    if (errs.length) { showErr(`<b>The team numbers need fixing.</b> ${esc(errs[0])}.`); return; }
    const rows = E.tplPlan(tpl, counts), wcPlaces = rows.reduce((a, r) => a + (r.wcJoin || 0), 0);
    const wcHave = S.teams.filter(t => t.entry === 'WC' && (t.status === 'approved' || t.status === 'pending')).length;
    if (wcHave > wcPlaces) { showErr(`<b>${wcHave} Wild Card teams are already registered</b> but this plan has places for ${wcPlaces}. Raise the totals or remove teams on the Wild Cards page.`); return; }
    applyTemplate(key, counts);
    const s = S.settings;
    s.name = String(fd.get('name') || 'Squad Cup').trim(); s.regCloses = String(fd.get('regCloses')); s.prize = String(fd.get('prize') || '').trim(); s.organiser = String(fd.get('organiser') || '').trim(); s.startDate = String(fd.get('startDate') || '');
    if (Cloud.on) { s.emailFrom = String(fd.get('emailFrom') || '').trim(); s.emailName = String(fd.get('emailName') || '').trim(); s.siteUrl = location.origin; }
    s.regOpen = !!fd.get('regOpen'); s.notifyPaused = !!fd.get('notifyPaused');
    const lines = k => String(fd.get(k) || '').split('\n').map(x => x.trim().slice(0, 200)).filter(Boolean).slice(0, 20);
    s.rulesMatch = lines('rulesMatch'); s.rulesFair = lines('rulesFair');
    S.stages.forEach(st => { if (st.status === 'draft' && st.tpl && st.kind !== 'cs') st.matchCount = E.templateCounts(tpl, counts)[st.tpl].matches; });
    if (!S.stages.length) { const active = slotTeams().filter(t => t.status === 'pending' || t.status === 'approved').sort((a, b) => a.slotNo - b.slotNo);
      active.slice(s.slots).forEach(t => { t.status = 'waitlist'; t.slotNo = null; }); promoteWaitlist(); }
    syncTargets(); log('Settings saved', pathText()); save(); toast('Saved'); render(); return;
  }
  if (kind === 'settings') {
    if (S.stages.length === 0) { delete S.settings.template; delete S.settings.tplCounts; }
    // Check the bracket first: slots a multiple of 12, and every stage's team count a multiple of 12 ending with a Grand Final of 12.
    // Nothing is saved if it doesn't work. (Locked counts are disabled inputs, so read them from the form, not FormData.)
    const slots = S.stages.length ? S.settings.slots : Number(fd.get('slots'));
    // Wild Cards: on (a multiple of 12) or off (0). Locked once they have joined a stage.
    const wcCount = Math.max(0, Math.min(4992, Math.floor(Number(fd.get('wildCards'))) || E.GROUP_SIZE));   // checked below: a multiple of 12
    const wc = wcJoined() ? Number(S.settings.wildCards) || 0 : fd.get('wcOn') ? wcCount : 0;
    const lockedN = lockedPathCount(), oldPath = bracket().path;   // stages that exist or are running keep their real counts
    const newPath = [...f.querySelectorAll('[name=path]')].map((i, k) => k < lockedN ? (S.stages[k + 1]?.entering ?? oldPath[k]) : Number(i.value));
    const newWc = wc ? (fd.get('wcStage') !== null ? Number(fd.get('wcStage')) || 0 : bracket().wcStage) : 0;
    // Stage names: '' means the default; what's shown = the name or the default.
    const newNames = [...f.querySelectorAll('[name=sname]')].map(i => E.cleanStageName(i.value));
    const shownNames = newNames.map((x, i) => x || E.defaultStageName(i, newNames.length));
    {
      const showErr = html => { const box = document.getElementById('setErr'); if (box) { box.innerHTML = `<div class="notice" style="border-color:var(--ff-red);margin-top:12px">${html}</div>`; box.scrollIntoView({ block: 'center' }); } toast('Not saved: see the message above Save'); };
      if (!S.stages.length && !E.slotsOk(slots)) { showErr(`<b>Total slots must be a multiple of 12</b> (24, 36, 48 … 240, 252 …), so every group has exactly 12 teams. ${esc(String(fd.get('slots')))} is not.`); return; }
      const dup = shownNames.find((x, i) => shownNames.findIndex(y => y.toLowerCase() === x.toLowerCase()) !== i);
      if (dup) { showErr(`<b>Two stages are called "${esc(dup)}".</b> Give every stage a different name.`); return; }
      const probs = formatProblems({ slots, wildCards: wc, path: newPath, wcStage: newWc, stageNames: newNames });
      if (probs.length) { showErr(`<b>The stage team counts need fixing.</b> ${esc(probs[0])}.`); return; }
      const wcHave = S.teams.filter(t => t.entry === 'WC' && (t.status === 'approved' || t.status === 'pending')).length;
      if (!wcJoined() && wcHave > wc) { showErr(`<b>${wcHave} Wild Card team${wcHave > 1 ? 's are' : ' is'} already registered.</b> ${wc ? `Allow at least ${wcHave}` : 'Keep Wild Cards on'}, or remove ${wcHave > 1 ? 'them' : 'it'} on the <a href="#/admin/wildcards">Wild Cards page</a> first.`); return; }
      if (fd.get('finalMode') === 'rush' && newPath[newPath.length - 1] > E.GROUP_SIZE) { showErr(`<b>Champion Rush needs a Grand Final of 12 teams</b> (one room). Your final has ${newPath[newPath.length - 1]}. Choose Normal mode or a 12-team final.`); return; }
    }
    const s = S.settings;
    s.path = newPath; s.wcStage = newWc; s.wildCards = wc; s.wcLast = wcCount;
    s.stageNames = newNames; S.stages.forEach(st => { if (shownNames[st.index]) st.name = shownNames[st.index]; });
    { const f2 = FORMATS[fd.get('preset')]; if (f2) { s.stage1Top = f2.stage1Top; s.laterTop = f2.laterTop; } }   // remembered for filling new stages
    s.name = String(fd.get('name') || 'Justice Cup Season 2').trim(); s.regCloses = String(fd.get('regCloses')); s.prize = String(fd.get('prize') || '').trim(); s.organiser = String(fd.get('organiser') || '').trim(); s.startDate = String(fd.get('startDate') || '');
    if (Cloud.on) { s.emailFrom = String(fd.get('emailFrom') || '').trim(); s.emailName = String(fd.get('emailName') || '').trim(); s.siteUrl = location.origin; }
    s.regOpen = !!fd.get('regOpen'); s.notifyPaused = !!fd.get('notifyPaused');
    { const num = (k, d, max) => { const v = Math.floor(Number(fd.get(k))); return v >= 1 && v <= max ? v : d; };
      // Matches per group for each stage (stages already published keep their real number; a draft stage takes the new one).
      const mts = [...f.querySelectorAll('[name=mt]')].map((i, k) => S.stages[k] && S.stages[k].status !== 'draft' ? S.stages[k].matchCount : Math.max(1, Math.min(30, Math.floor(Number(i.value)) || E.MATCHES)));
      s.stageMatches = mts; s.matchesPerStage = mts[mts.length > 1 ? mts.length - 2 : 0]; s.finalMatches = mts[mts.length - 1];
      S.stages.forEach(st => { if (st.status === 'draft' && mts[st.index]) st.matchCount = mts[st.index]; });
      s.finalMode = fd.get('finalMode') === 'rush' ? 'rush' : 'normal'; s.rushTarget = num('rushTarget', 80, 999);
      const lines = k => String(fd.get(k) || '').split('\n').map(x => x.trim().slice(0, 200)).filter(Boolean).slice(0, 20);
      s.rulesMatch = lines('rulesMatch'); s.rulesFair = lines('rulesFair'); }
    if (!S.stages.length) {
      s.slots = Math.max(24, Math.min(4992, Number(fd.get('slots')) || 252));   // already checked: a multiple of 12
      // Lowering slots pushes the latest registrations to the waitlist; raising pulls waitlist in.
      const active = slotTeams().filter(t => t.status === 'pending' || t.status === 'approved').sort((a, b) => a.slotNo - b.slotNo);
      active.slice(s.slots).forEach(t => { t.status = 'waitlist'; t.slotNo = null; });
      promoteWaitlist();
    }
    syncTargets();
    log('Settings saved', `slots ${s.slots}, wild cards ${wc ? wc : 'off'}, stages ${pathText()}`); save(); toast('Saved'); render(); return;
  }
  if (kind === 'ad') { addAd(f); return; }
  if (kind === 'sponsor') { addSponsor(f); return; }
  if (kind === 'wildcard') {
    const data = readTeamForm(f); wcDraft = data;
    wcErrors = E.validateTeam(data, allPlayers(), S.teams.filter(t => t.status !== 'rejected').map(t => t.name));
    data.logo = wcLogo;
    if (!wcErrors.length) { const t = makeTeam(data, 'WC', 'admin'); wcLogo = null; log('Wild Card added', t.code + ' ' + t.name); wcDraft = null; save(); toast('Wild Card added: ' + t.code); }
    render(); return;
  }
  if (kind === 'wcinvite') {
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    const inv = { token: [...a].map(b => b.toString(16).padStart(2, '0')).join(''), note: String(fd.get('note') || '').trim().slice(0, 40), status: 'open', createdAt: new Date().toISOString() };
    S.wcInvites.push(inv); log('Wild Card invite created', inv.note || inv.token.slice(0, 6)); save(); toast('Invite link created'); render(); return;
  }
  if (kind === 'wcemail') {
    const inv = S.wcInvites.find(i => i.token === f.dataset.token), email = String(fd.get('email') || '').trim().toLowerCase();
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) { toast('Enter a valid email'); return; }
    if (!Cloud.on) { inv.email = email; save(); toast('Offline demo: no email is sent. Copy the link instead.'); render(); return; }
    const btn = f.querySelector('button'); btn.disabled = true;
    Cloud.sendWcInvite(inv.token, email).then(ok => { if (ok) { inv.email = email; inv.emailedAt = new Date().toISOString(); log('Wild Card invite emailed', email); save(); toast('Invite emailed to ' + email); } else toast('Not sent: email limit reached or email not set up'); render(); }, err => { toast(err.message); render(); });
    return;
  }
  if (kind === 'wcregister') {
    const token = f.dataset.token, data = readTeamForm(f); formDraft = data;
    const errors = E.validateTeam(data, allPlayers(), S.teams.filter(t => t.status !== 'rejected').map(t => t.name));
    if (!formLogo) errors.push('Team logo is required');
    if (!fd.get('agree')) errors.push('Please accept the rules');
    data.logo = formLogo; wcFormErrors = errors;
    if (errors.length) { render(); window.scrollTo(0, 0); return; }
    if (Cloud.on) {
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Submitting…';
      Cloud.registerWildcard(token, data).then(r => { lastRegistered = { ...r, players: [] }; session.myTeam = r.code; save(); formDraft = null; formLogo = null; wcFormErrors = []; delete wcCheck[token]; location.hash = '#/registered/' + r.code; },
        err => { wcFormErrors = [err.message]; render(); window.scrollTo(0, 0); });
      return;
    }
    const inv = S.wcInvites.find(i => i.token === token);
    if (!inv || inv.status !== 'open') { wcFormErrors = ['This invite is no longer valid']; render(); return; }
    const t = makeTeam(data, 'WC', 'invite'); t.status = 'pending'; demoSetPass(t, genPass(), 'email'); session.myTeam = t.code;
    inv.status = 'used'; inv.teamId = t.id; inv.usedAt = new Date().toISOString();
    log('Wild Card registered by invite', t.code + ' ' + t.name); formDraft = null; formLogo = null; wcFormErrors = []; save();
    location.hash = '#/registered/' + t.code; return;
  }
  if (kind === 'setpw') {
    const pw = String(fd.get('pw') || '').trim(), mail = !!fd.get('email'), t = team(f.dataset.id);
    if (pw && (pw.length < 6 || /\s/.test(pw))) { toast('Use 6–40 characters with no spaces'); return; }
    if (!confirmed(f, `Set a new password for ${t.name}?${mail ? '\nIt will be emailed to ' + t.players[0].email + '.' : ''}\nThe team will be signed out on every device.`)) return;
    if (!Cloud.on) { demoSetPass(t, pw || genPass(), 'admin'); pwResult = { id: t.id, emailed: false }; log('Team password changed', t.code + ' ' + t.name); done('Password saved (demo: not emailed)'); return; }
    const btn = f.querySelector('button'); btn.disabled = true;
    Cloud.setPassword(t.id, pw, mail).then(res => { pwResult = { id: t.id, emailed: res.emailed }; toast(mail && !res.emailed ? 'Password saved, but not emailed: set up Brevo and the sender email first' : 'Password saved'); render(); },
      err => { btn.disabled = false; toast(err.message); });
    return;
  }
  if (kind === 'editteam') {
    const t = team(f.dataset.id), data = readTeamForm(f); data.subs = data.subs || [];
    // Only problems this edit adds block saving; a clash already in old data is shown on the Teams page instead.
    const errors = newTeamErrors(t, data, S.teams.filter(x => x.id !== t.id && x.status !== 'rejected').map(x => x.name));
    // Teams added by CSV import may have no logo, so the admin can save without one (initials are shown instead).
    editErrors = errors;
    if (errors.length) { rerenderKeeping(f); window.scrollTo(0, 0); return; }
    const changes = [];
    if (t.name !== data.name) changes.push('name');
    if (t.logo !== editLogo) changes.push('logo');
    data.players.forEach((p, i) => ['name', 'mobile', 'email', 'uid'].forEach(k => { if ((t.players[i] || {})[k] !== p[k]) changes.push('P' + (i + 1) + ' ' + k); }));
    if (JSON.stringify(t.subs || []) !== JSON.stringify(data.subs)) changes.push('substitute');
    const emailChanged = (t.players[0] || {}).email !== data.players[0].email;
    t.name = data.name; t.logo = editLogo; t.players = data.players; t.subs = data.subs; t.captainMobile = data.players[0].mobile;
    log('Team edited', (t.code || '') + ' ' + t.name + ': ' + (changes.join(', ') || 'no changes'));
    editFor = null; save();
    toast(changes.length ? 'Saved' + (Cloud.on && emailChanged ? '. Captain email changed: send a new login from Teams.' : '') : 'No changes');
    location.hash = t.entry === 'WC' ? '#/admin/wildcards' : '#/admin/teams'; return;
  }
  if (kind === 'walink') {
    const k = f.dataset.k, link = String(fd.get('link')).trim();
    if (link && !/^https:\/\/(chat\.whatsapp\.com|wa\.me)\//.test(link)) { toast('Paste a WhatsApp invite link (https://chat.whatsapp.com/…)'); return; }
    const [si, label] = k.split('|'); const stg = S.stages[Number(si)], g = stg.groups.find(x => x.label === label);
    const L = S.groupLinks[k] = S.groupLinks[k] || { link: '', invites: {} };
    const changed = L.link !== link; L.link = link;
    if (link && changed) g.teamIds.forEach(id => {
      S.notifications = S.notifications.filter(n => !(n.key === 'invite|' + id + '|' + k && n.status === 'queued'));
      const old = S.notifications.find(n => n.key === 'invite|' + id + '|' + k); if (old) old.key += '|old';
      if (L.invites[id] !== 'joined') L.invites[id] = 'pending';
    });
    log('WhatsApp link saved', stg.name + ' ' + label); save(); toast('Link saved · invites queued'); render(); return;
  }
  if (kind === 'room') {
    const { m } = findMatch(f.dataset.m); m.roomId = String(fd.get('roomId')).trim(); m.roomPass = String(fd.get('roomPass')).trim();
    if (!m.roomId || !m.roomPass) return;
    m.status = 'room';
    { const fm = findMatch(f.dataset.m); m.checkins.forEach(id => notifyT(id, m.id, 'match_room', [team(id)?.name, matchLabel(fm.st, fm.g, m) + ' (' + m.map + ', ' + m.time + ')', m.roomId, m.roomPass, fm.g.teamIds.indexOf(id) + 1])); }
    log('Room released', m.id); save(); toast('Room details sent to checked-in teams'); render(); return;
  }
  if (kind === 'results') {
    const { st: fs, g, m } = findMatch(f.dataset.m); const res = {}; const used = new Set(); roomErr = '';
    if (fs.kind === 'cs') {
      g.teamIds.forEach(id => { res[id] = { rounds: Math.floor(Number(fd.get('rounds_' + id))), kills: Math.max(0, Math.floor(Number(fd.get('kills_' + id)) || 0)) }; });
      const chk = E.csGame(res, g.teamIds); if (chk.errors.length) roomErr = chk.errors[0];
    } else
    for (const id of g.teamIds) {
      const ns = !!fd.get('ns_' + id), place = Number(fd.get('place_' + id)), kills = Number(fd.get('kills_' + id)) || 0;
      if (ns) { res[id] = { noShow: true, place: null, kills: 0 }; continue; }
      if (!place) { roomErr = 'Choose a position for ' + team(id).name + ' or mark no-show.'; break; }
      if (used.has(place)) { roomErr = 'Position ' + place + ' is used twice.'; break; }
      used.add(place); res[id] = { place, kills };
    }
    const shots = [...f.querySelector('[name=shots]').files].map(x => x.name);
    if (!roomErr && !shots.length && !f.dataset.demo) roomErr = 'Upload at least one screenshot.';
    if (roomErr) { rerenderKeeping(f); return; }   // keep the positions and kills the admin typed
    const admin = session.role === 'admin';   // the admin is the approver, so their own entry is published at once
    m.results = res; m.screenshots = shots.length ? shots : ['demo-screenshot.png']; m.resultStatus = admin ? 'approved' : 'submitted';
    if (admin) csSettle(fs, g);
    log(admin ? 'Results entered and published' : 'Results submitted', m.id); save(); toast(admin ? 'Results published: points are on the leaderboard' : 'Sent to admin for approval. Points appear once approved.'); render(); return;
  }
});
document.addEventListener('change', e => {
  const el = e.target, act = el.dataset.act; if (!act) return;
  const st = el.dataset.s != null && el.dataset.s !== '' && S.stages[+el.dataset.s] ? S.stages[+el.dataset.s] : curStage();
  if (act === 'filter') { teamFilter.status = el.value; render(); }
  if (act === 'waTplTeam') { waTplTeam = el.value; render(); return; }
  if (act === 'dashMatch') { location.hash = '#/admin?mr=' + encodeURIComponent(el.value); return; }
  if (act === 'tplCount') { const form = el.closest('form'), key = form.elements.template.value; form.querySelector('#pathEd').innerHTML = tplEditor(key, readTplCounts(form, E.TEMPLATES[key])); return; }
  if (act === 'preset' && el.closest('form')?.dataset.form === 'settings' && (el.value.startsWith('tpl:') || el.closest('form').elements.template)) {
    const form = el.closest('form');
    if (S.stages.length) { toast('The format can only change before the first stage is generated'); el.value = formatOf(S.settings); return; }
    { const box = form.querySelector('#finalModeBox'); if (box) box.hidden = el.value.startsWith('tpl:'); }
    if (el.value.startsWith('tpl:')) { form.querySelector('#pathEd').innerHTML = tplEditor(el.value.slice(4), el.value.slice(4) === S.settings.template ? S.settings.tplCounts : {}); return; }
    form.querySelector('#pathEd').innerHTML = pathEditor(S.settings.slots, 0, E.suggestPath(S.settings.slots, 0, 8, 6).path, 0, S.settings.wcLast, null, null);
  }
  if (act === 'preset') { const f = FORMATS[el.value], form = el.closest('form');
    if (f && form && form.dataset.form === 'settings') {
      if (form.elements.finalMode) form.elements.finalMode.value = f.finalMode;
      // Fill the stage team counts and matches from this format (stages that already exist stay as they are).
      refreshPathEd(form, (slots, wc, path, ws, mts) => { const keep = path.slice(0, lockedPathCount());
        const t = keep.length ? E.suggestPath(slots, wc, f.stage1Top, f.laterTop, { path: keep, wcStage: ws }) : E.suggestPath(slots, wc, f.stage1Top, f.laterTop);
        const n = t.path.length + 1, fixed = i => S.stages[i] && S.stages[i].status !== 'draft';
        return { ...t, mts: Array.from({ length: n }, (_, i) => fixed(i) ? mts[i] : i === n - 1 ? f.finalMatches : f.matchesPerStage) }; });
    } }
  // Settings → stage team counts: re-work the stages after the one that changed.
  // Settings → number of stages: spread the counts evenly between Stage 1 (or the last locked stage) and the Grand Final.
  if (act === 'pathCount') { const form = el.closest('form'), want = Math.floor(Number(el.value));
    refreshPathEd(form, (slots, wc, path, ws) => {
      const fin = path[path.length - 1], keep = path.slice(0, lockedPathCount());
      const out = want >= 2 && want <= 21 ? E.spreadPath(slots, want, fin, keep) : null;
      if (!out) { toast(`${want} stages don't fit between ${keep.length ? keep[keep.length - 1] : slots} and a ${fin}-team Grand Final (every stage needs fewer teams than the one before, and enough for each group to send one). Try another number, or change the final's size.`); el.value = path.length + 1; return null; }
      return { path: out, wcStage: fixWc(wc, out, ws <= out.length ? ws : 0, slots) };
    });
    if (form.elements.preset) form.elements.preset.value = 'custom'; }
  if (act === 'sname') { const form = el.closest('form'); if (form) refreshPathEd(form, (slots, wc, path, wcStage) => ({ path, wcStage })); }
  if (act === 'path' || act === 'pathBase' || act === 'pathWc' || act === 'pathWcOn') { const form = el.closest('form');
    if (form) { refreshPathEd(form, (slots, wc, path, ws) => act === 'pathWc' ? { path, wcStage: ws } : tidyPath(slots, wc, path, ws, act === 'path' ? Number(el.dataset.k) : lockedPathCount() - 1));
      if (form.elements.preset) form.elements.preset.value = 'custom'; } }
  if (act === 'adFile') { const file = el.files[0]; if (file) readAdFile(file); return; }
  if (act === 'spFile') { const file = el.files[0]; if (file) readSpFile(file); return; }
  if (act === 'tlogo') { const file = el.files[0]; if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('Use a PNG, JPG or WEBP image'); return; }
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 256 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); S.settings.logo = c.toDataURL('image/png'); log('Tournament logo changed', ''); save(); toast('Logo saved'); render(); };
    img.onerror = () => { URL.revokeObjectURL(url); toast('Could not read that image'); }; img.src = url; }
  if (act === 'logo') {
    const form = el.closest('form'), kind = form.dataset.form;
    const keep = readTeamForm(form);
    readLogo(el.files[0], url => {
      if (kind === 'wildcard') { wcLogo = url; wcDraft = keep; }
      else if (kind === 'editteam') { editLogo = url; const t = team(form.dataset.id); render(); const f2 = document.querySelector('[data-form=editteam]'); f2.teamName.value = keep.name; [...keep.players.map((p, i) => ['p' + i, p]), ...(keep.subs || []).map(p => ['s0', p])].forEach(([key, p]) => ['name', 'mobile', 'email', 'uid'].forEach(k => f2[key + k] && (f2[key + k].value = p[k]))); return; }
      else { formLogo = url; formDraft = keep; }
      render();
    });
  }
  if (act === 'move') {
    const from = Number(el.dataset.from), to = Number(el.value), id = el.dataset.id;
    const U = units(st);
    if (U[to].teamIds.length >= unitSize(st)) { toast(`That group is full (${unitSize(st)})`); render(); return; }
    U[from].teamIds = U[from].teamIds.filter(x => x !== id); U[to].teamIds.push(id);
    log('Team moved', team(id).name + ' → ' + gName(st, U[to])); save(); render();
  }
  if (act === 'placeWc' && el.value !== '') {
    const to = Number(el.value), id = el.dataset.id;
    const U = units(st);
    if (U[to].teamIds.length >= unitSize(st)) { toast(`That group is full (${unitSize(st)})`); render(); return; }
    U[to].teamIds.push(id); st.wcTray = st.wcTray.filter(x => x !== id);
    log('Wild Card placed', team(id).name + ' → ' + gName(st, U[to]) + ' slot ' + U[to].teamIds.length); save(); render();
  }
  if (act === 'import') {
    const file = el.files[0]; if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      const rows = parseCsv(String(rd.result)); let ok = 0; const bad = [];
      rows.slice(1).forEach((r, i) => {
        if (!r.some(x => x.trim())) return;
        // Google Forms adds a Timestamp column first; skip it if present.
        const c = /\d{1,2}\/\d{1,2}\/\d{4}/.test(r[0]) ? r.slice(1) : r;
        const data = { name: (c[0] || '').trim(), players: [0, 1, 2, 3].map(k => ({ name: (c[1 + k * 4] || '').trim(), mobile: (c[2 + k * 4] || '').replace(/\D/g, '').slice(-10), email: (c[3 + k * 4] || '').trim().toLowerCase(), uid: (c[4 + k * 4] || '').replace(/\D/g, '') })) };
        const errs = E.validateTeam(data, allPlayers(), S.teams.filter(t => t.status !== 'rejected').map(t => t.name));
        if (errs.length) bad.push('Row ' + (i + 2) + ': ' + errs[0]); else { makeTeam(data, 'SLOT', 'google_import'); ok++; }
      });
      log('Google Form import', ok + ' teams imported, ' + bad.length + ' skipped'); save(); render();
      toast(ok + ' imported' + (bad.length ? ', ' + bad.length + ' skipped' : ''));
      if (bad.length) showInfo('Skipped rows:\n' + bad.slice(0, 20).join('\n'));
    };
    rd.readAsText(file);
  }
});
document.addEventListener('input', e => {
  if (e.target.dataset.act === 'bsearch') { bracketQuery = e.target.value; const pos = e.target.selectionStart; render(); const el = document.querySelector('[data-act=bsearch]'); el.focus(); el.setSelectionRange(pos, pos);
    if (!params().phase && bracketQuery) { const st = curStage(); if (st) location.hash = '#/bracket?phase=' + st.index; } return; }
  if (e.target.dataset.act === 'search') { teamFilter.q = e.target.value; const pos = e.target.selectionStart; render(); const el = document.querySelector('[data-act=search]'); el.focus(); el.setSelectionRange(pos, pos); }
});
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const act = el.dataset.act, st = el.dataset.s != null && el.dataset.s !== '' && S.stages[+el.dataset.s] ? S.stages[+el.dataset.s] : curStage();
  const done = (msg) => { save(); if (msg) toast(msg); render(); };
  switch (act) {
    case 'copy': e.preventDefault(); navigator.clipboard?.writeText(el.dataset.text).then(() => toast('Copied'), () => toast(el.dataset.text)); break;
    case 'waFilter': e.preventDefault(); waFilter = el.dataset.f; render(); break;
    case 'waRemindStart': { const day = fmtDay(S.settings.startDate) || 'the first match day', time = curStage()?.groups?.[0]?.matches?.[0]?.time || '6:00 PM';
      const before = S.notifications.length; S.teams.filter(t => t.status === 'approved').forEach(t => notifyT(t.id, 'start', 'tournament_reminder', [t.name, S.settings.name, day, time]));
      const n = S.notifications.length - before; log('Tournament reminder queued', n + ' teams'); done(n ? n + ' reminders queued' : 'Already queued'); break; }
    case 'waRemindMatch': { const st = curStage(); if (!st) break; const before = S.notifications.length;
      st.groups.forEach(g => { const m = g.matches.find(x => !mDone(x)); if (m) g.teamIds.forEach(id => notifyT(id, m.id, 'match_reminder', [team(id)?.name, matchLabel(st, g, m), m.time, m.map])); });
      const n = S.notifications.length - before; log('Match reminders queued', n + ' teams'); done(n ? n + ' reminders queued' : 'Already queued'); break; }
    case 'waSend': { const n = S.notifications.find(x => x.id === el.dataset.id); n.status = 'sent'; n.sentAt = new Date().toISOString();
      if (n.type === 'invite') { const L = S.groupLinks[n.key.split('|').slice(2, 4).join('|')]; if (L && L.invites[n.teamId] !== 'joined') L.invites[n.teamId] = 'sent'; }
      save(); toast('Marked as sent'); setTimeout(render, 50); break; }
    case 'waAuto': {
      const ids = el.dataset.id ? [el.dataset.id] : S.notifications.filter(n => n.status === 'queued' && team(n.teamId)?.waOptIn).map(n => n.id);
      if (!ids.length) { toast('Nothing to send'); break; }
      if (!el.dataset.id && !confirmed(el, `Send ${ids.length} WhatsApp message${ids.length > 1 ? 's' : ''} to captains now?`)) break;
      const mark = id => { const n = S.notifications.find(x => x.id === id); if (n) { n.status = 'sent'; n.sentAt = new Date().toISOString(); waMarkInvite(n); } };
      if (!Cloud.on) { ids.forEach(mark); log('WhatsApp sent automatically (demo)', ids.length + ' messages'); done(ids.length + ' marked sent (demo: nothing was really sent)'); break; }
      el.disabled = true; el.textContent = 'Sending…';
      Cloud.waSend(ids).then(r => {
        const skip = new Map((r.skipped || []).map(x => [x.id, x.reason]));
        ids.filter(id => !skip.has(id)).forEach(mark);
        const why = [...new Set(skip.values())];
        waAuto = null; save(); render();
        toast(r.sent + ' sent' + (skip.size ? ' · ' + skip.size + ' skipped: ' + why.join(', ') : '') + '. Check the delivery log for Meta\'s answer.');
      }, err => { toast(err.message); render(); });
      break; }
    case 'waLog': Cloud.waLog().then(rows => { waLogRows = rows || []; render(); }, err => toast(err.message)); break;
    case 'waLogClose': waLogRows = null; render(); break;
    case 'waFail': { const n = S.notifications.find(x => x.id === el.dataset.id); n.status = 'failed';
      if (n.type === 'invite') { const L = S.groupLinks[n.key.split('|').slice(2, 4).join('|')]; if (L) L.invites[n.teamId] = 'failed'; }
      log('Message failed', team(n.teamId)?.name + ' ' + n.type); done('Marked failed'); break; }
    case 'waMarkAll': { let c = 0; S.notifications.forEach(n => { if (n.status === 'queued') { n.status = 'sent'; c++;
      if (n.type === 'invite') { const L = S.groupLinks[n.key.split('|').slice(2, 4).join('|')]; if (L && L.invites[n.teamId] !== 'joined') L.invites[n.teamId] = 'sent'; } } });
      log('Messages marked sent', c); done(c + ' marked sent'); break; }
    case 'invite': { const L = S.groupLinks[el.dataset.k]; L.invites[el.dataset.t] = el.dataset.v; log('Invite ' + el.dataset.v, team(el.dataset.t).name); done(); break; }
    case 'sendLogin': { const t = team(el.dataset.id); if (!confirmed(el, 'Email a new password to ' + t.players[0].email + '?')) break;
      Cloud.sendLogins([t.id]).then(n => { if (n) { delete loginNote[t.id]; toast('Login emailed to ' + t.players[0].email); } else { loginNote[t.id] = 'Not sent: email is not set up (Brevo key or sender missing)'; toast(loginNote[t.id]); } render(); }, err => { loginNote[t.id] = 'Not sent: ' + err.message; toast(err.message); render(); }); break; }
    case 'sendLoginsMissing': { const ids = S.teams.filter(t => t.status !== 'rejected' && !S.loginSent?.[t.id]).map(t => t.id);
      if (!ids.length) { toast('Every team already has its login'); break; }
      if (!confirmed(el, 'Email login passwords to ' + ids.length + ' captains? (Brevo free plan: 300 emails/day)')) break;
      Cloud.sendLogins(ids.slice(0, 300)).then(n => { toast(n + ' login emails queued'); render(); }, err => toast(err.message)); break; }
    case 'emailLog': Cloud.emailLog().then(rows => { emailLogRows = rows || []; render(); }, err => toast(err.message)); break;
    case 'emailLogClose': emailLogRows = null; render(); break;
    case 'togglePw': showPw = !showPw; render(); break;
    case 'sameNameToggle': sameNameOpen = !sameNameOpen; render(); break;
    case 'adDot': { const box = el.closest('.ads'); if (box) adShow(box, Number(el.dataset.i)); break; }
    case 'adToggle': { const a = adsList()[+el.dataset.i]; if (!a) break; a.active = !a.active; log(a.active ? 'Ad shown' : 'Ad hidden', a.message.slice(0, 60)); done(a.active ? 'Ad is showing' : 'Ad hidden'); break; }
    case 'adMove': { const L = adsList().slice(), i = +el.dataset.i, j = i + Number(el.dataset.d); if (j < 0 || j >= L.length) break; [L[i], L[j]] = [L[j], L[i]]; S.settings.ads = L; done(); break; }
    case 'adDel': { const a = adsList()[+el.dataset.i]; if (!a || !confirmed(el, 'Delete this ad?')) break; S.settings.ads = adsList().filter(x => x !== a);
      if (Cloud.on && a.kind === 'video' && !a.src.startsWith('data:')) Cloud.removeAd(a.src).catch(() => {});
      log('Ad deleted', (a.message || '').slice(0, 60)); done('Ad deleted'); break; }
    case 'spToggle': { const sp = sponsorsList()[+el.dataset.i]; if (!sp) break; sp.active = !sp.active; log(sp.active ? 'Sponsor shown' : 'Sponsor hidden', sp.name); done(sp.active ? 'Sponsor is showing' : 'Sponsor hidden'); break; }
    case 'spMove': { const L = sponsorsList().slice(), i = +el.dataset.i, j = i + Number(el.dataset.d); if (j < 0 || j >= L.length) break; [L[i], L[j]] = [L[j], L[i]]; S.settings.sponsors = L; done(); break; }
    case 'spDel': { const sp = sponsorsList()[+el.dataset.i]; if (!sp || !confirmed(el, `Delete the sponsor “${sp.name}”?`)) break; S.settings.sponsors = sponsorsList().filter(x => x !== sp); log('Sponsor deleted', sp.name); done('Sponsor deleted'); break; }
    case 'tlogoRemove': e.preventDefault(); delete S.settings.logo; log('Tournament logo removed', ''); done('Logo removed'); break;
    case 'sameRoom': { const fm = findMatch(el.dataset.m), pm = prevRoom(fm.g, fm.m), f = el.closest('form'); if (pm) { f.roomId.value = pm.roomId; f.roomPass.value = pm.roomPass; toast('Filled from Match ' + pm.no + '. Click Release room to send it.'); } break; }
    case 'deleteTeam': { const t = team(el.dataset.id); if (!t) break;
      const inStage = S.stages.some(st => st.groups.some(g => g.teamIds.includes(t.id)));
      if (!confirmed(el, `Delete ${t.name} (${t.code || 'no ID'}) for good?${inStage ? '\nThis team is already in a group: it will be removed from its groups and results too.' : ''}\nThis cannot be undone.`)) break;
      S.stages.forEach(st => { st.groups.forEach(g => { g.teamIds = g.teamIds.filter(id => id !== t.id); g.matches.forEach(m => { if (m.results) delete m.results[t.id]; m.checkins = (m.checkins || []).filter(id => id !== t.id); }); });
        if (st.qualified) st.qualified = st.qualified.filter(id => id !== t.id); if (st.wcTray) st.wcTray = st.wcTray.filter(id => id !== t.id); });
      S.teams = S.teams.filter(x => x.id !== t.id); S.complaints = S.complaints.filter(c => c.teamId !== t.id); S.notifications = S.notifications.filter(n => n.teamId !== t.id);
      Object.values(S.groupLinks).forEach(L => { if (L.invites) delete L.invites[t.id]; });
      log('Team deleted', (t.code || '') + ' ' + t.name); if (!S.stages.length) promoteWaitlist(); done(t.name + ' deleted'); break; }
    case 'lbOpen': lbOpen.has(el.dataset.k) ? lbOpen.delete(el.dataset.k) : lbOpen.add(el.dataset.k); render(); break;
    case 'signout': Cloud.signOut().then(() => { session.role = null; save(); location.hash = '#/staff'; render(); }); break;
    case 'role': e.preventDefault(); session.role = el.dataset.r || null; save(); location.hash = session.role === 'admin' ? '#/admin' : session.role === 'room' ? '#/room' : '#/staff'; render(); break;
    case 'teamlogout': session.mustChange = false; squadEdit = false; if (Cloud.on) { Cloud.teamLogout().then(render); break; } session.teamCode = null; done(); break;
    case 'subDecide': {
      const r = (S.subRequests || []).find(x => String(x.id) === el.dataset.id), yes = el.dataset.v === 'yes'; if (!r) break;
      const ans = askText(el, yes ? 'Approve this substitute? Message to the team (optional):' : 'Reject this request? Tell the team why:', yes ? 'Approved. Good luck!' : '');
      if (ans === null) return;
      if (Cloud.on) { el.disabled = true; Cloud.decideSub(r.id, yes, ans).then(() => { toast(yes ? 'Substitute approved' : 'Request rejected'); render(); }, err => { toast(err.message); render(); }); break; }
      const t = team(r.teamId), old = t.players[r.out - 1];
      if (yes) {
        const next = { name: t.name, players: t.players.map((p, i) => i === r.out - 1 ? r.player : p), subs: (t.subs || []).filter(x => x.uid !== r.player.uid) };
        const errs = newTeamErrors(t, next, []); if (errs.length) { toast('Cannot approve: ' + errs[0]); break; }
        t.players = next.players; t.subs = next.subs; t.captainMobile = t.players[0].mobile;
      }
      r.status = yes ? 'approved' : 'rejected'; r.answer = ans; r.decidedAt = new Date().toISOString();
      notifyT(t.id, r.id, 'substitute_update', [t.name, old?.name, r.player.name, yes ? 'approved' : 'not approved', ans || 'none']);
      log('Substitute ' + (yes ? 'approved' : 'rejected'), `${t.code} ${t.name}: ${old?.name} → ${r.player.name}`); done(yes ? 'Substitute approved' : 'Request rejected'); break; }
    case 'reloadAll': el.disabled = true; Cloud.loadAll().then(() => { toast('Up to date'); render(); }, err => { toast(err.message); render(); }); break;
    case 'squadEdit': squadEdit = !squadEdit; squadDraft = null; squadErrors = []; render(); break;
    case 'checkin': if (Cloud.on && !Cloud.role) { el.disabled = true; Cloud.checkin(el.dataset.m).then(() => { toast('Checked in ✅'); render(); }, err => { toast(err.message); render(); }); break; }
    { const { m } = findMatch(el.dataset.m); if (!m.checkins.includes(el.dataset.t)) m.checkins.push(el.dataset.t); log('Checked in', team(el.dataset.t).name + ' ' + m.id); done('Checked in ✅'); break; }
    case 'demoTpl': {
      const t = E.TEMPLATES[el.dataset.k]; if (!t) break;
      if (!confirmed(el, `Replace ALL tournament data with a ${t.label} demo (stages played up to a live stage)? The bracket format becomes this template.`)) break;
      (Cloud.on ? Cloud.reset() : Promise.resolve()).then(() => { loadDemoTemplate(t.key); save(); toast(t.label + ' demo loaded'); location.hash = '#/admin/stages'; render(); }, err => toast(err.message));
      break;
    }
    case 'sample': case 'demoTour': {
      const tour = act === 'demoTour';
      if (!confirmed(el, tour ? 'Replace ALL tournament data with a demo tournament (264 teams, Stages 1–2 played, Stage 3 live)?' : 'Replace ALL tournament data with 252 sample teams + 12 Wild Cards? Registration stays open.')) break;
      (Cloud.on ? Cloud.reset() : Promise.resolve()).then(() => {
        const keep = S.settings; loadSample(); if (Cloud.on) S.settings = keep;
        delete S.settings.template; delete S.settings.tplCounts;
        if (Number(S.settings.wildCards) % E.GROUP_SIZE) S.settings.wildCards = wcTeams().length;   // Wild Cards must be a multiple of 12
        S.settings.regOpen = true;
        if (tour) { const why = stage1Blocked(); if (why) { save(); toast('Sample teams loaded, but ' + why); render(); return; } loadDemoTournament(); }
        log(tour ? 'Demo tournament loaded' : 'Sample data loaded', tour ? 'Stages 1–2 played, Stage 3 live' : '252 slot teams + 12 Wild Cards');
        save(); toast(tour ? 'Demo tournament loaded' : 'Sample data loaded'); render();
      }, err => toast(err.message));
      break;
    }
    case 'reset': if (confirmed(el, 'Delete ALL teams, stages and results and start empty? Registration opens again.')) { (Cloud.on ? Cloud.reset() : Promise.resolve()).then(() => { const keep = S.settings; S = fresh(); if (Cloud.on) S.settings = keep; S.settings.regOpen = true; session.teamCode = null; log('Reset everything', 'registration open'); done('Reset: registration is open'); }, err => toast(err.message)); } break;
    case 'approve': { const t = team(el.dataset.id); if (t.status === 'rejected' && t.entry === 'SLOT') { if (usedSlots() >= S.settings.slots) { toast('No free slot'); return; } t.slotNo = freeSlotNo(); } t.status = 'approved'; t.reason = ''; notify(t.id, 'approved', '', approvedText(t)); log('Team approved', t.code + ' ' + t.name); done(t.name + ' approved'); break; }
    case 'reject': { const t = team(el.dataset.id); const why = askText(el, 'Reason for rejecting ' + t.name + '?', 'Duplicate player'); if (why === null) return; t.status = 'rejected'; t.reason = why; t.slotNo = null; log('Team rejected', t.code + ' — ' + why); promoteWaitlist(); done(); break; }
    case 'approveAll': { const n = slotTeams().filter(t => t.status === 'pending').map(t => { t.status = 'approved'; notify(t.id, 'approved', '', approvedText(t)); }).length; log('Bulk approve', n + ' teams'); done(n + ' approved'); break; }
    case 'export': {
      const head = ['Team ID', 'Slot', 'Status', 'Entry', 'Team name', ...[1, 2, 3, 4].flatMap(i => ['P' + i + ' In Game Name', 'P' + i + ' Mobile', 'P' + i + ' Email', 'P' + i + ' UID'])];
      const rows = S.teams.map(t => [t.code, t.slotNo || '', t.status, t.entry, t.name, ...t.players.flatMap(p => [p.name, p.mobile, p.email, p.uid])]);
      // A leading = + - @ would run as a formula in Excel or Sheets; prefix it with ' so it stays text.
      const cell = x => { let v = String(x ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      const csv = [head, ...rows].map(r => r.map(cell).join(',')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'teams.csv'; a.click(); break;
    }
    case 'wcRevoke': { const inv = S.wcInvites.find(i => i.token === el.dataset.token); if (!confirmed(el, 'Cancel this invite link? It will stop working.')) break; inv.status = 'revoked'; log('Wild Card invite cancelled', inv.note || inv.token.slice(0, 6)); done('Invite cancelled'); break; }
    case 'removeWc': S.teams = S.teams.filter(t => t.id !== el.dataset.id); log('Wild Card removed', el.dataset.id); done(); break;
    case 'pathDel': {   // Settings: remove one stage; the ones after it are re-worked
      const form = el.closest('form'), k = Number(el.dataset.k);
      refreshPathEd(form, (slots, wc, path, ws, mts, names) => { path.splice(k, 1); mts.splice(k + 1, 1); names.splice(k + 1, 1); return { ...tidyPath(slots, wc, path, ws > k + 1 ? ws - 1 : ws, k - 1), mts, names }; });
      form.elements.preset.value = 'custom'; break;
    }
    case 'pathAdd': {   // Settings: one more stage; the unlocked counts are spread evenly again
      const form = el.closest('form');
      refreshPathEd(form, (slots, wc, path, ws) => {
        const fin = path[path.length - 1], keep = path.slice(0, lockedPathCount()), out = E.spreadPath(slots, path.length + 2, fin, keep);
        if (!out) { toast(`No room for another stage between ${keep.length ? keep[keep.length - 1] : slots} teams and a ${fin}-team Grand Final`); return null; }
        return { path: out, wcStage: fixWc(wc, out, ws, slots) };
      });
      form.elements.preset.value = 'custom'; break;
    }
    case 'gen1': {
      const why = stage1Blocked(); if (why) { toast(why); return; }
      const ids = slotTeams().filter(t => t.status === 'approved').sort((a, b) => a.slotNo - b.slotNo).map(t => t.id);
      const stage = buildStage(0, ids, el.dataset.mode); S.stages.push(stage); S.settings.regOpen = false;
      log('Stage 1 generated', ids.length + ' teams, ' + stage.groups.length + ' groups (' + el.dataset.mode + ')'); done(stage.groups.length + ' groups created'); break;
    }
    case 'autoWc': {
      autoPlaceWc(st); done('Wild Cards placed'); break;
    }
    case 'publish': { const err = publishStage(st); if (err) { toast(err); return; } done(st.name + ' published'); break; }
    case 'simulate': { simulateStage(st); log('Results simulated', st.name); done('All results simulated and approved'); break; }
    case 'qualify': { qualifyStage(st); done(st.final ? '🏆 Tournament finished' : st.qualified.length + ' teams qualified'); break; }
    case 'genTpl': {
      const ps = tplRows().find(r => r.key === el.dataset.k); if (!ps) return;
      const why = tplBlocked(ps); if (why) { toast(why); return; }
      const stage = buildTplStage(ps, el.dataset.mode || 'seeded'); S.stages.push(stage);
      if (ps.entry === 'slots') S.settings.regOpen = false;
      log(stage.name + ' generated', stage.entering + ' teams' + (stage.wcTray.length ? ' incl. ' + stage.wcTray.length + ' Wild Cards' : ''));
      location.hash = '#/admin/stages?s=' + stage.index; done(stage.name + ' created'); break;
    }
    case 'genNext': {
      const stage = buildStage(st.index + 1, st.qualified, 'seeded');
      const want = bracket().path[st.index];
      if (stage.entering !== want || stage.entering % E.GROUP_SIZE) {
        const wcMsg = stage.wcJoin !== (Number(S.settings.wildCards) || 0) && st.index + 1 === bracket().wcStage ? ` ${wcTeams().length} Wild Card teams are approved but ${S.settings.wildCards} are planned.` : '';
        toast(`${stage.name} should have ${want} teams but would get ${stage.entering}${stage.wcJoin ? ' (incl. ' + stage.wcJoin + ' Wild Cards)' : ''}.${wcMsg}`); return;
      }
      S.stages.push(stage);
      log(stage.name + ' generated', stage.entering + ' teams' + (stage.wcJoin ? ' incl. ' + stage.wcJoin + ' Wild Cards' : '')); done(stage.name + ' created'); break;
    }
    case 'approveResult': { const { st: fs, g, m } = findMatch(el.dataset.m); m.resultStatus = 'approved'; csSettle(fs, g); notifyMatchResult(m); log('Result approved', m.id); done('Approved'); break; }
    case 'returnResult': { const { m } = findMatch(el.dataset.m); m.resultStatus = 'none'; m.results = null; log('Result sent back', m.id); done('Sent back'); break; }
    case 'approveAllResults': { S.stages.forEach(s => s.groups.forEach(g => { g.matches.forEach(m => { if (m.resultStatus === 'submitted') { m.resultStatus = 'approved'; notifyMatchResult(m); } }); csSettle(s, g); })); log('Bulk result approve', ''); done('All approved'); break; }
    case 'openFix': openFix = openFix === el.dataset.k ? null : el.dataset.k; render(); break;
    case 'viewShot': { const box = document.createElement('div'); box.className = 'lightbox'; box.innerHTML = '<img alt="Screenshot">'; box.firstChild.src = el.src; box.addEventListener('click', () => box.remove()); document.body.appendChild(box); break; }
    case 'resolve': { const c = S.complaints[el.dataset.i]; const ans = askText(el, 'Reply to the team:', el.dataset.v === 'kept' ? 'Result checked, no change.' : 'Result corrected.'); if (ans === null) return; c.status = el.dataset.v; c.answer = ans; log('Complaint ' + c.status, c.matchLabel); done(); break; }
    case 'mstatus': { const { m } = findMatch(el.dataset.m); m.status = el.dataset.s; log('Match ' + el.dataset.s, m.id); done('Match ' + m.no + ' is now ' + ({ checkin: 'open for check-in', room: 'room released', live: 'live', completed: 'completed' }[el.dataset.s] || el.dataset.s)); break; }
    case 'checkinAll': { const { g, m } = findMatch(el.dataset.m); m.checkins = g.teamIds.slice(); done('All teams checked in'); break; }
    case 'randomFill': {
      const { st: fs, g } = findMatch(el.dataset.m); const f = el.closest('form');
      if (fs.kind === 'cs') { const r = randomCs(g.teamIds); g.teamIds.forEach(id => { f['rounds_' + id].value = r[id].rounds; f['kills_' + id].value = r[id].kills; }); f.dataset.demo = '1'; break; }
      const r = randomResults(g.teamIds);
      g.teamIds.forEach(id => { f['place_' + id].value = String(r[id].place); f['kills_' + id].value = r[id].kills; f['ns_' + id].checked = false; });
      f.dataset.demo = '1'; break;
    }
  }
});
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
if (Cloud.on) {
  app.innerHTML = '<p class="muted">Loading…</p>';
  Cloud.init().then(r => { session.role = r; save(); render(); }, err => { app.innerHTML = `<div class="errors">Could not connect to the database: ${esc(err.message)}</div>`; });
} else render();
