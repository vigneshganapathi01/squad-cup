'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useMemo, useState } from 'react';
import { api, ApiError, logout } from '@/lib/api';
import { ADMIN_ICON } from '@/lib/icons';
import { Avatar, Errors, StatusBadge } from '@/lib/look';
import { OcrUpload } from '@/components/ocr-upload';
import { Ask } from '@/components/ask';
import { AdminStages } from '@/components/admin-stages';
import { AdminRoom, AdminResults } from '@/components/admin-room';
import { AdminAds, AdminComplaints, AdminLog, AdminWhatsapp, downloadCsv } from '@/components/admin-ops';
import { DemoData, ImportCsv, SameNames, SubRequests, TeamEditor } from '@/components/admin-team-tools';
import type { AdminTeam, TeamStatus } from '@/lib/types';
import { useAuthed } from '@/lib/use-session';

// Admin in the demo's layout (app.js adminShell): sidebar on the left, the section on the right.
interface StaffTournament {
  id: string;
  slug: string;
  name: string;
  status: string;
  capacity: number;
  wildcardSlots: number;
  regOpen: boolean;
  organiser: string | null;
  prizePool: string | null;
  regOpensAt: string | null;
  regClosesAt: string | null;
  startsAt: string | null;
  rules: string | null;
}
interface Invite {
  id: string;
  label: string | null;
  email: string | null;
  status: 'OPEN' | 'USED' | 'REVOKED';
  createdAt: string;
  team: { code: string; name: string; status: TeamStatus } | null;
}
type Action = 'APPROVE' | 'REJECT' | 'WITHDRAW' | 'PROMOTE' | 'RESTORE';
type View = 'teams' | 'wildcards' | 'stages' | 'room' | 'results' | 'ocr' | 'whatsapp' | 'complaints' | 'ads' | 'log' | 'settings';

const ACTIONS: Record<TeamStatus, Action[]> = {
  PENDING: ['APPROVE', 'REJECT', 'WITHDRAW'],
  WAITLIST: ['PROMOTE', 'APPROVE', 'REJECT', 'WITHDRAW'],
  APPROVED: ['REJECT', 'WITHDRAW'],
  REJECTED: ['RESTORE'],
  WITHDRAWN: ['RESTORE'],
};
const ACTION_LABEL: Record<Action, string> = { APPROVE: 'Approve', REJECT: 'Reject', WITHDRAW: 'Withdraw', PROMOTE: 'Give slot', RESTORE: 'Restore' };
const GOOD: Action[] = ['APPROVE', 'PROMOTE', 'RESTORE'];
const FILTERS = ['all', 'pending', 'approved', 'waitlist', 'rejected', 'withdrawn'] as const;

export default function AdminPage() {
  const router = useRouter();
  const { data: tournaments, state, error, reload } = useAuthed<StaffTournament[]>('/admin/tournaments');
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<View>('teams');
  const t = tournaments?.find((x) => x.id === picked) ?? tournaments?.[0] ?? null;

  if (state === 'login')
    return (
      <div className="card" style={{ maxWidth: 420, margin: 'auto' }}>
        <h1>Staff login</h1>
        <p className="sub">Please sign in as staff.</p>
        <Link className="btn" href="/staff/login">
          Sign in
        </Link>
      </div>
    );
  if (state === 'error') return <div className="errors">{error}</div>;
  if (!tournaments) return <p className="muted">Loading…</p>;
  if (!t) return <div className="notice">You have no tournaments yet.</div>;

  const nav: Array<[View, string, string]> = [
    ['teams', 'Teams', 'admin/teams'],
    ['wildcards', 'Wild Cards', 'admin/wildcards'],
    ['stages', 'Stages & groups', 'admin/stages'],
    ['room', 'Room panel', 'room'],
    ['results', 'Results', 'admin/results'],
    ['ocr', 'Upload screenshots', 'admin/ocr'],
    ['whatsapp', 'Messages', 'admin/whatsapp'],
    ['complaints', 'Complaints', 'admin/complaints'],
    ['ads', 'Ads', 'admin/ads'],
    ['log', 'Activity log', 'admin/log'],
    ['settings', 'Settings', 'admin/settings'],
  ];
  return (
    <div className="admin">
      <aside className="side">
        <div className="side-brand">
          <span className="logo">JC</span>
          <div>
            <b>{t.name}</b>
            <span className={`badge ${t.regOpen ? 'b-ok' : 'b-warn'}`}>{t.regOpen ? 'Registration open' : 'Registration closed'}</span>
          </div>
        </div>
        <div className="side-h">Manage</div>
        {nav.map(([v, label, icon]) => (
          <a
            key={v}
            href={`#${v}`}
            className={view === v ? 'on' : ''}
            onClick={(e) => {
              e.preventDefault();
              setView(v);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ADMIN_ICON[icon]} />
            </svg>
            <span>{label}</span>
          </a>
        ))}
        {tournaments.length > 1 ? (
          <>
            <div className="side-h">Tournament</div>
            <select value={t.id} onChange={(e) => setPicked(e.target.value)} aria-label="Tournament" style={{ margin: '4px 6px' }}>
              {tournaments.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <div className="side-foot">
          <Link href="/">View public site ↗</Link>
          <a
            href="#logout"
            onClick={async (e) => {
              e.preventDefault();
              await logout();
              router.push('/staff/login');
            }}
          >
            Sign out
          </a>
          <span className="muted small">Signed in as staff</span>
        </div>
      </aside>
      <div className="admin-main">
        {view === 'teams' ? (
          <Teams t={t} />
        ) : view === 'wildcards' ? (
          <Invites t={t} />
        ) : view === 'stages' ? (
          <AdminStages tournamentId={t.id} slots={t.capacity} wildCards={t.wildcardSlots} />
        ) : view === 'room' ? (
          <AdminRoom tournamentId={t.id} canApprove />
        ) : view === 'results' ? (
          <AdminResults tournamentId={t.id} />
        ) : view === 'whatsapp' ? (
          <AdminWhatsapp tournamentId={t.id} />
        ) : view === 'complaints' ? (
          <AdminComplaints tournamentId={t.id} />
        ) : view === 'ads' ? (
          <AdminAds tournamentId={t.id} />
        ) : view === 'log' ? (
          <AdminLog />
        ) : view === 'settings' ? (
          <Settings t={t} onSaved={reload} />
        ) : (
          <OcrUpload tournamentId={t.id} />
        )}
      </div>
    </div>
  );
}

function Teams({ t }: { t: StaffTournament }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [q, setQ] = useState('');
  const [reload, setReload] = useState(0);
  const { data: teams, state, error } = useAuthed<AdminTeam[]>(`/admin/tournaments/${t.id}/teams`, [reload]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<{ team: AdminTeam; action: Action } | null>(null);
  const [bulk, setBulk] = useState<'approve' | 'logins' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const editTeam = teams?.find((x) => x.id === editing) ?? null;
  const pending = (teams ?? []).filter((x) => x.status === 'PENDING').length;
  const noLogin = (teams ?? []).filter((x) => !x.hasPassword && x.status !== 'REJECTED' && x.status !== 'WITHDRAWN').length;

  async function runBulk(kind: 'approve' | 'logins') {
    setBulk(null);
    setMsg(null);
    setBusy('bulk');
    try {
      if (kind === 'approve') {
        const r = await api<{ approved: number; failed: string[] }>(`/admin/tournaments/${t.id}/teams/approve-pending`, { method: 'POST' });
        setMsg({ ok: !r.failed.length, text: `${r.approved} teams approved.${r.failed.length ? ' Not approved: ' + r.failed.join('; ') : ''}` });
      } else {
        const r = await api<{ queued: number; left: number }>(`/admin/tournaments/${t.id}/teams/send-missing-logins`, { method: 'POST' });
        setMsg({ ok: true, text: `${r.queued} login emails queued.${r.left ? ` ${r.left} more wait for tomorrow (300 a day).` : ''}` });
      }
      setReload((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (teams ?? []).filter(
      (x) =>
        (filter === 'all' || x.status === filter.toUpperCase()) &&
        (!s || x.name.toLowerCase().includes(s) || x.code.toLowerCase().includes(s) || x.members.some((m) => m.gameUid.includes(s) || m.mobile.includes(s))),
    );
  }, [teams, filter, q]);
  const filled = (teams ?? []).filter((x) => x.entry === 'SLOT' && (x.status === 'PENDING' || x.status === 'APPROVED')).length;

  async function run(team: AdminTeam, action: Action) {
    setBusy(team.id);
    setMsg(null);
    setAsk(null);
    try {
      const r = await api<{ code: string; status: TeamStatus; slotNo: number | null }>(`/admin/teams/${team.id}/decision`, {
        method: 'POST',
        json: { action },
      });
      setMsg({ ok: true, text: `${r.code} ${team.name}: now ${r.status.toLowerCase()}${r.slotNo ? `, slot ${r.slotNo}` : ''}.` });
      setReload((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="row between">
        <h1>Teams</h1>
        <div className="row">
          {pending ? (
            <button type="button" className="btn green small" disabled={busy === 'bulk'} onClick={() => setBulk('approve')}>
              Approve all pending ({pending})
            </button>
          ) : null}
          {noLogin ? (
            <button
              type="button"
              className="btn ghost small"
              disabled={busy === 'bulk'}
              title="Emails a login link to every team that has not set its password yet (Brevo free plan: 300 emails a day)"
              onClick={() => setBulk('logins')}
            >
              Email logins not used yet ({noLogin})
            </button>
          ) : null}
          <ImportCsv
            tournamentId={t.id}
            onDone={(ok, text) => {
              setMsg({ ok, text });
              setReload((n) => n + 1);
            }}
          />
          {teams?.length ? (
            <button
              type="button"
              className="btn ghost small"
              onClick={() =>
                downloadCsv(`teams-${t.slug}.csv`, [
                  ['Team ID', 'Team', 'Entry', 'Status', 'Slot', 'Captain email', 'Player', 'In Game Name', 'UID', 'Mobile', 'Player email'],
                  ...teams.flatMap((x) =>
                    x.members.map((m) => [
                      x.code,
                      x.name,
                      x.entry,
                      x.status,
                      x.slotNo,
                      x.loginEmail,
                      m.isSub ? 'Sub' : m.slot,
                      m.ign,
                      m.gameUid,
                      m.mobile,
                      m.email ?? '',
                    ]),
                  ),
                ])
              }
            >
              Export CSV
            </button>
          ) : null}
        </div>
      </div>
      <p className="sub">
        {filled}/{t.capacity} slots filled.
      </p>
      {msg ? (
        msg.ok ? (
          <div className="notice" style={{ marginBottom: 12 }}>
            {msg.text}
          </div>
        ) : (
          <div className="errors">{msg.text}</div>
        )
      ) : null}
      {state === 'error' ? <div className="errors">{error}</div> : null}
      {editTeam ? (
        <TeamEditor
          team={editTeam}
          onClose={() => setEditing(null)}
          onChanged={(text) => {
            setMsg({ ok: true, text });
            setReload((n) => n + 1);
          }}
        />
      ) : null}
      <SubRequests tournamentId={t.id} onChanged={() => setReload((n) => n + 1)} />
      {teams ? <SameNames teams={teams} onOpen={(id) => setEditing(id)} /> : null}
      <div className="row" style={{ marginBottom: 10 }}>
        <input placeholder="Search team, Team ID, UID or mobile" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        <select value={filter} onChange={(e) => setFilter(e.target.value as (typeof FILTERS)[number])} style={{ maxWidth: 160 }}>
          {FILTERS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {!teams ? (
        <p className="muted">Loading…</p>
      ) : (
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>Slot</th>
                <th>Team ID</th>
                <th>Team</th>
                <th>Captain</th>
                <th>Players (UID)</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((x) => {
                const cap = x.members.find((m) => m.isCaptain) ?? x.members[0];
                return (
                  <tr key={x.id}>
                    <td>{x.slotNo ?? '—'}</td>
                    <td>{x.code}</td>
                    <td>
                      <span className="tn">
                        <Avatar name={x.name} />
                        <span>{x.name}</span>
                        {x.entry === 'WILDCARD' ? <span className="badge b-wc">WC</span> : null}
                      </span>
                    </td>
                    <td>
                      {cap?.ign}
                      <br />
                      <span className="small muted">
                        {cap?.mobile}
                        {x.waOptIn ? ' · WhatsApp ✓' : ''}
                      </span>
                    </td>
                    <td className="small">
                      {x.members.map((m) => (
                        <div key={m.slot}>
                          {m.ign} ({m.gameUid}){m.isSub ? ' · sub' : ''}
                        </div>
                      ))}
                    </td>
                    <td>
                      <StatusBadge status={x.status} />
                    </td>
                    <td>
                      <div className="row">
                        <button type="button" className="btn ghost small" onClick={() => setEditing(x.id)}>
                          Edit
                        </button>
                        {ACTIONS[x.status].map((a) => (
                          <button
                            key={a}
                            disabled={busy === x.id}
                            className={`btn small ${GOOD.includes(a) ? 'green' : 'red'}`}
                            onClick={() => (a === 'APPROVE' ? run(x, a) : setAsk({ team: x, action: a }))}
                          >
                            {ACTION_LABEL[a]}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {teams && !shown.length ? <p className="muted">No teams here.</p> : null}
      {ask ? (
        <Ask msg={`${ACTION_LABEL[ask.action]} ${ask.team.name} (${ask.team.code})?`} onYes={() => run(ask.team, ask.action)} onNo={() => setAsk(null)} />
      ) : null}
      {bulk ? (
        <Ask
          msg={
            bulk === 'approve'
              ? `Approve all ${pending} pending teams?`
              : `Email a login link to ${noLogin} teams that have not set their password yet? (Brevo free plan: 300 emails a day)`
          }
          onYes={() => runBulk(bulk)}
          onNo={() => setBulk(null)}
        />
      ) : null}
    </>
  );
}

function Invites({ t }: { t: StaffTournament }) {
  const [reload, setReload] = useState(0);
  const { data: invites, state } = useAuthed<Invite[]>(`/admin/tournaments/${t.id}/wildcard-invites`, [reload]);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [copied, setCopied] = useState(false);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const label = String(f.get('note') ?? '').trim(),
      email = String(f.get('email') ?? '').trim();
    setError(null);
    try {
      const r = await api<{ link: string }>(`/admin/tournaments/${t.id}/wildcard-invites`, {
        method: 'POST',
        json: { ...(label ? { label } : {}), ...(email ? { email } : {}) },
      });
      setLink(r.link);
      setCopied(false);
      form.reset();
      setReload((n) => n + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError('Something went wrong.', 0));
    }
  }

  async function revoke(id: string) {
    try {
      await api(`/admin/wildcard-invites/${id}/revoke`, { method: 'POST' });
      setReload((n) => n + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError('Something went wrong.', 0));
    }
  }

  if (state === 'login' || state === 'error')
    return (
      <>
        <h1>Wild Cards</h1>
        <div className="notice">You do not have permission to manage Wild Card invites.</div>
      </>
    );
  const open = (invites ?? []).filter((i) => i.status === 'OPEN').length;
  return (
    <>
      <h1>Wild Cards</h1>
      <p className="sub">
        {t.wildcardSlots} Wild Card places
        {open ? ` · ${open} invite${open > 1 ? 's' : ''} waiting` : ''}. Wild Card teams are <b>not shown on the public site</b> until you place them.
      </p>
      <div className="card">
        <h3>Invite links</h3>
        <p className="small muted">Each link lets one team register as a Wild Card with the same form as everyone else. Send it privately.</p>
        <form onSubmit={create} className="row">
          <input name="note" placeholder="Who is it for? (e.g. Creator Kings)" maxLength={80} style={{ flex: 1, minWidth: 180 }} />
          <input name="email" type="email" placeholder="Captain email (optional, sends the link)" style={{ flex: 1, minWidth: 180 }} />
          <button className="btn small">Create invite link</button>
        </form>
        {error ? <Errors message={error.message} errors={error.errors} /> : null}
        {link ? (
          <div className="invite">
            <div className="row between">
              <b>New invite link</b>
              <span className="badge b-acc">Shown once</span>
            </div>
            <input readOnly value={link} className="small" style={{ margin: '8px 0' }} />
            <div className="row">
              <button
                className="btn small"
                onClick={() =>
                  navigator.clipboard?.writeText(link).then(
                    () => setCopied(true),
                    () => undefined,
                  )
                }
              >
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <a
                className="btn small ghost"
                target="_blank"
                rel="noopener"
                href={`https://wa.me/?text=${encodeURIComponent(`You're invited as a Wild Card team in ${t.name}! Register your squad here (private link, do not share): ${link}`)}`}
              >
                WhatsApp
              </a>
            </div>
          </div>
        ) : null}
        {(invites ?? []).map((i) => (
          <div key={i.id} className="invite">
            <div className="row between">
              <b>{i.label ?? i.email ?? 'Wild Card invite'}</b>
              {i.status === 'OPEN' ? (
                <span className="badge b-acc">Waiting</span>
              ) : i.status === 'USED' ? (
                <span className="badge b-ok">Registered</span>
              ) : (
                <span className="badge b-bad">Cancelled</span>
              )}
            </div>
            <div className="small muted">
              {new Date(i.createdAt).toLocaleString('en-IN')}
              {i.email ? ` · 📧 ${i.email}` : ''}
              {i.team ? ` · Used by ${i.team.code} ${i.team.name}` : ''}
            </div>
            {i.status === 'OPEN' ? (
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn small ghost" onClick={() => revoke(i.id)}>
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}

/** <input type="datetime-local"> wants local time without a zone; the API takes ISO. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

/** Admin → Settings (demo viewSettings): tournament details and the registration switch. */
function Settings({ t, onSaved }: { t: StaffTournament; onSaved: () => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<null | boolean>(null);

  async function patch(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/admin/tournaments/${t.id}`, { method: 'PATCH', json: body });
      setMsg({ ok: true, text: done });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) ?? '').trim();
    await patch(
      {
        name: text('name'),
        organiser: text('organiser') || null,
        prizePool: text('prizePool') || null,
        capacity: Number(text('capacity')),
        wildcardSlots: Number(text('wildcardSlots')),
        regOpensAt: fromLocal(text('regOpensAt')),
        regClosesAt: fromLocal(text('regClosesAt')),
        startsAt: fromLocal(text('startsAt')),
        rules: text('rules') || null,
      },
      'Settings saved.',
    );
  }

  const open = t.regOpen && t.status === 'REGISTRATION';
  return (
    <>
      <h1>Settings</h1>
      {msg ? <div className={msg.ok ? 'notice' : 'errors'}>{msg.text}</div> : null}

      <div className="card">
        <div className="row between">
          <div>
            <h2 style={{ margin: 0 }}>Registration</h2>
            <p className="sub" style={{ margin: '4px 0 0' }}>
              {open
                ? 'Open: teams can register now.'
                : t.status === 'DRAFT'
                  ? 'Hidden: the tournament is not shown to visitors yet.'
                  : 'Closed: the form is off.'}
            </p>
          </div>
          <button type="button" className={`btn ${open ? 'red' : 'green'}`} disabled={busy} onClick={() => setAsk(!open)}>
            {open ? 'Close registration' : 'Open registration'}
          </button>
        </div>
      </div>
      {ask !== null ? (
        <Ask
          msg={ask ? 'Open registration? The tournament becomes visible and teams can register.' : 'Close registration? The form stops taking new teams.'}
          onNo={() => setAsk(null)}
          onYes={() => {
            const o = ask;
            setAsk(null);
            void patch(o ? { status: 'REGISTRATION', regOpen: true } : { regOpen: false }, o ? 'Registration is open.' : 'Registration is closed.');
          }}
        />
      ) : null}

      <DemoData tournamentId={t.id} onChanged={onSaved} />

      <form className="card" onSubmit={save} key={t.id + t.name + t.capacity}>
        <h2 style={{ marginTop: 0 }}>Tournament</h2>
        <div className="grid g2">
          <label>
            Name
            <input name="name" defaultValue={t.name} required minLength={3} maxLength={120} />
          </label>
          <label>
            Organiser
            <input name="organiser" defaultValue={t.organiser ?? ''} maxLength={120} />
          </label>
          <label>
            Prize pool
            <input name="prizePool" defaultValue={t.prizePool ?? ''} maxLength={80} placeholder="₹50,000" />
          </label>
          <label>
            Slots (multiple of 12)
            <input name="capacity" type="number" min={24} step={12} defaultValue={t.capacity} required />
          </label>
          <label>
            Wild Card places
            <input name="wildcardSlots" type="number" min={0} max={500} defaultValue={t.wildcardSlots} required />
          </label>
          <label>
            Registration opens
            <input name="regOpensAt" type="datetime-local" defaultValue={toLocal(t.regOpensAt)} />
          </label>
          <label>
            Registration closes
            <input name="regClosesAt" type="datetime-local" defaultValue={toLocal(t.regClosesAt)} />
          </label>
          <label>
            Tournament starts
            <input name="startsAt" type="datetime-local" defaultValue={toLocal(t.startsAt)} />
          </label>
        </div>
        <label>
          Rules (shown on the Rules page)
          <textarea name="rules" rows={8} defaultValue={t.rules ?? ''} maxLength={20000} />
        </label>
        <button className="btn" disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </form>
    </>
  );
}
