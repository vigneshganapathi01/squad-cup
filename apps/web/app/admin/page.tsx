'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, logout, mediaSrc } from '@/lib/api';
import { scrollTop } from '@/components/v3-look';
import { ADMIN_ICON } from '@/lib/icons';
import { Avatar, Errors, StatusBadge } from '@/lib/look';
import { OcrUpload } from '@/components/ocr-upload';
import { Ask } from '@/components/ask';
import { AdminStages } from '@/components/admin-stages';
import { AdminRoom, AdminResults } from '@/components/admin-room';
import { AdminAds } from '@/components/admin-ads';
import { AdminDashboard, type AdminCounts } from '@/components/admin-dashboard';
import { ADMIN_NAV, VIEW_NEEDS, type AdminView } from '@/components/admin-nav';
import { AdminBanner } from '@/components/admin-banner';
import { AdminStaff } from '@/components/admin-staff';
import { AdminComplaints, AdminLog, downloadCsv } from '@/components/admin-ops';
import { Settings, type StaffTournament } from '@/components/admin-settings';
import { AdminWhatsapp } from '@/components/admin-whatsapp';
import { ImportCsv, SameNames, SubRequests, TeamEditor } from '@/components/admin-team-tools';
import type { AdminTeam, TeamStatus } from '@/lib/types';
import { useT } from '@/lib/tournament-context';
import { useAuthed } from '@/lib/use-session';

// Admin in the demo's layout (app.js adminShell): sidebar on the left, the section on the right.
interface Invite {
  id: string;
  label: string | null;
  email: string | null;
  status: 'OPEN' | 'USED' | 'REVOKED';
  createdAt: string;
  team: { code: string; name: string; status: TeamStatus } | null;
}
type Action = 'APPROVE' | 'REJECT' | 'WITHDRAW' | 'PROMOTE' | 'RESTORE';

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
  const { data: me } = useAuthed<{ user?: { name: string; email: string }; permissions?: string[] }>('/auth/me');
  const allowed = (v: AdminView) => !VIEW_NEEDS[v] || !!me?.permissions?.includes(VIEW_NEEDS[v]);
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<AdminView>('dashboard');
  const [counts, setCounts] = useState<AdminCounts | null>(null);
  const [fix, setFix] = useState<string | null>(null);
  const { refresh } = useT();
  const t = tournaments?.find((x) => x.id === picked) ?? tournaments?.[0] ?? null;
  const id = t?.id;
  const loadCounts = useCallback(() => {
    if (id) api<AdminCounts>(`/admin/tournaments/${id}/overview`).then(setCounts, () => undefined);
  }, [id]);
  // The numbers in the sidebar are read again whenever a page is opened.
  useEffect(loadCounts, [loadCounts, view]);
  function go(v: AdminView) {
    setFix(null);
    setView(v);
    scrollTop();
  }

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

  return (
    <div className="admin">
      <aside className="side">
        <div className="side-brand">
          {t.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="logo" src={mediaSrc(t.logoUrl)} alt="" style={{ objectFit: 'contain' }} />
          ) : (
            <span className="logo">JC</span>
          )}
          <div>
            <b>{t.name}</b>
            <span className={`badge ${t.regOpen ? 'b-ok' : 'b-warn'}`}>{t.regOpen ? 'Registration open' : 'Registration closed'}</span>
          </div>
        </div>
        {ADMIN_NAV.map(([title, items]) => (
          <Fragment key={title}>
            <div className="side-h">{title}</div>
            {items.filter(([v]) => allowed(v)).map(([v, label, icon, count]) => {
              const waiting = (counts && count?.(counts)) || 0;
              return (
                <a key={v} href={`#${v}`} className={view === v ? 'on' : ''} onClick={(e) => (e.preventDefault(), go(v))}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={ADMIN_ICON[icon]} />
                  </svg>
                  <span>{label}</span>
                  {waiting ? <em>{waiting > 999 ? '999+' : waiting}</em> : null}
                </a>
              );
            })}
          </Fragment>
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
          <span className="muted small" style={{ overflowWrap: 'anywhere' }}>
            {me?.user ? `${me.user.email} · ${allowed('admins') ? 'Super admin' : 'Admin'}` : 'Signed in as staff'}
          </span>
        </div>
      </aside>
      <div className="admin-main">
        <div className="page-body">
        {view === 'dashboard' ? (
          <AdminDashboard key={t.id} t={t} n={counts} go={go} />
        ) : view === 'teams' ? (
          <Teams t={t} />
        ) : view === 'wildcards' ? (
          <Invites t={t} />
        ) : view === 'stages' ? (
          <AdminStages tournamentId={t.id} slots={t.capacity} wildCards={t.wildcardSlots} onSaved={reload} />
        ) : view === 'room' ? (
          <AdminRoom tournamentId={t.id} canApprove />
        ) : view === 'results' ? (
          <AdminResults tournamentId={t.id} openMatch={fix} />
        ) : view === 'whatsapp' ? (
          <AdminWhatsapp key={t.id} tournamentId={t.id} onChanged={loadCounts} />
        ) : view === 'complaints' ? (
          <AdminComplaints
            tournamentId={t.id}
            onChanged={loadCounts}
            onFix={(m) => {
              go('results');
              setFix(m);
            }}
          />
        ) : view === 'admins' && allowed('admins') ? (
          <AdminStaff />
        ) : view === 'banner' && allowed('banner') ? (
          <AdminBanner key={t.id} tournamentId={t.id} onSaved={reload} />
        ) : view === 'ads' && allowed('ads') ? (
          <AdminAds tournamentId={t.id} />
        ) : view === 'log' ? (
          <AdminLog />
        ) : view === 'settings' ? (
          <Settings
            t={t}
            onSaved={() => {
              reload();
              refresh();
              loadCounts();
            }}
          />
        ) : (
          <OcrUpload tournamentId={t.id} />
        )}
        </div>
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
  const [note, setNote] = useState('');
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

  async function run(team: AdminTeam, action: Action, reason?: string) {
    setBusy(team.id);
    setMsg(null);
    setAsk(null);
    try {
      const r = await api<{ code: string; status: TeamStatus; slotNo: number | null }>(`/admin/teams/${team.id}/decision`, {
        method: 'POST',
        json: { action, note: reason?.trim() || undefined },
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
                  ['Team ID', 'Team', 'Entry', 'Status', 'Slot', 'Captain email', 'Manager ID', 'Manager', 'Manager mobile', 'Manager UID', 'Manager email', 'Player', 'In Game Name', 'UID', 'Mobile', 'Player email'],
                  ...teams.flatMap((x) =>
                    x.members.map((m) => [
                      x.code,
                      x.name,
                      x.entry,
                      x.status,
                      x.slotNo,
                      x.loginEmail,
                      x.manager?.code ?? '',
                      x.manager?.name ?? '',
                      x.manager?.mobile ?? '',
                      x.manager?.uid ?? '',
                      x.manager?.email ?? '',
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
                <th>Contact</th>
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
                        <Avatar name={x.name} logoUrl={x.logoUrl} size={x.logoUrl ? 44 : 22} />
                        <span>{x.name}</span>
                        {x.entry === 'WILDCARD' ? <span className="badge b-wc">WC</span> : null}
                      </span>
                    </td>
                    <td>
                      {x.manager ? (
                        <div style={{ marginBottom: 6 }}>
                          {x.manager.name} <span className="badge">Manager</span>
                          <br />
                          <span className="small muted">
                            {x.manager.mobile} · {x.manager.code}
                          </span>
                        </div>
                      ) : null}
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
                            onClick={() => {
                              if (a === 'APPROVE') return void run(x, a);
                              setNote('');
                              setAsk({ team: x, action: a });
                            }}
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
        <Ask msg={`${ACTION_LABEL[ask.action]} ${ask.team.name} (${ask.team.code})?`} onYes={() => run(ask.team, ask.action, ask.action === 'REJECT' ? note : undefined)} onNo={() => setAsk(null)}>
          {ask.action === 'REJECT' ? (
            <label className="small" style={{ display: 'block', marginBottom: 12 }}>
              Reason for the team (optional)
              <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. a player UID is not correct" />
              <span className="muted">Sent to the team by email.</span>
            </label>
          ) : null}
        </Ask>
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
