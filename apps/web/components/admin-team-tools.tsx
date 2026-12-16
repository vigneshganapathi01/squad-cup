'use client';
import * as E from '@justice/engine';
import { useMemo, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { StatusBadge } from '@/lib/look';
import type { AdminTeam, Manager, Member } from '@/lib/types';
import { useAuthed } from '@/lib/use-session';
import { Ask } from './ask';
import { blank, TeamForm, TeamPayload } from './team-form';

/** A team's members as the squad form's starting values. */
export function toPayload(name: string, members: Member[], manager?: Manager | null): TeamPayload {
  const row = (m?: Member) => (m ? { ign: m.ign, uid: m.gameUid, mobile: m.mobile, email: m.email ?? '' } : blank());
  const main = members.filter((m) => !m.isSub).sort((a, b) => a.slot - b.slot);
  const sub = members.find((m) => m.isSub);
  return { name, players: [0, 1, 2, 3].map((i) => row(main[i])), ...(manager ? { manager } : {}), ...(sub ? { sub: row(sub) } : {}) };
}

type SameRow = { teamId: string; teamName: string; uid: string; name: string };

/**
 * "Same name in different teams" (demo sameNameCard): the same In Game Name, or a look-alike (KUTTY / ᴋᴜᴛᴛʏ),
 * in more than one active team. Allowed, but screenshots then match the name by its teammates.
 */
export function SameNames({ teams, onOpen }: { teams: AdminTeam[]; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const groups = useMemo(() => {
    const active = teams
      .filter((t) => t.status !== 'REJECTED' && t.status !== 'WITHDRAWN')
      .map((t) => ({ id: t.id, name: t.name, players: t.members.map((m) => ({ uid: m.gameUid, name: m.ign })) }));
    return E.sameNames(active) as SameRow[][];
  }, [teams]);
  if (!groups.length) return null;
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="row between">
        <h3 style={{ margin: 0 }}>Same name in different teams · {groups.length}</h3>
        {groups.length > 6 ? (
          <button type="button" className="btn ghost small" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : 'Show all'}
          </button>
        ) : null}
      </div>
      <p className="small muted">
        These In Game Names look the same in more than one team (special letters and decorations ignored). That&apos;s allowed: they can be different players
        with different UIDs. On screenshots, each one is matched to the right team by the teammates next to it.
      </p>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Registered as</th>
            </tr>
          </thead>
          <tbody>
            {groups.slice(0, all ? 200 : 6).map((list) => (
              <tr key={list.map((x) => x.uid).join('-')}>
                <td>
                  <b>{list[0].name}</b>
                </td>
                <td className="small">
                  {list.map((x) => (
                    <div key={x.teamId + x.uid}>
                      {x.name} ·{' '}
                      <a
                        href={`#team-${x.teamId}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onOpen(x.teamId);
                        }}
                      >
                        {x.teamName}
                      </a>{' '}
                      <span className="muted">UID {x.uid}</span>
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface SubRow {
  id: string;
  team: { code: string; name: string };
  slot: number;
  leaves: string | null;
  player: { ign: string; uid: string; mobile: string; email: string | null };
  reason: string | null;
  answer: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

/** Admin: substitute requests from approved teams (demo subRequestsAdmin). Approving swaps the player in. */
export function SubRequests({ tournamentId, onChanged }: { tournamentId: string; onChanged: () => void }) {
  const [reload, setReload] = useState(0);
  const { data } = useAuthed<SubRow[]>(`/admin/tournaments/${tournamentId}/substitutes`, [reload]);
  const [open, setOpen] = useState<{ r: SubRow; yes: boolean } | null>(null);
  const [answer, setAnswer] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data?.length) return null;
  const waiting = data.filter((r) => r.status === 'PENDING');
  const answered = data.filter((r) => r.status !== 'PENDING').slice(0, 5);

  async function decide() {
    if (!open) return;
    setBusy(true);
    setMsg(null);
    try {
      await api(`/admin/substitutes/${open.r.id}/decision`, { method: 'POST', json: { approve: open.yes, answer: answer.trim() || undefined } });
      setMsg({ ok: true, text: open.yes ? `Substitute approved: ${open.r.player.ign} is in ${open.r.team.name}.` : 'Request rejected.' });
      setOpen(null);
      setReload((n) => n + 1);
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? [e.message, ...e.errors].join(' · ') : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <h3>Substitute requests {waiting.length ? <span className="badge b-warn">{waiting.length} open</span> : null}</h3>
      {msg ? <div className={msg.ok ? 'notice' : 'errors'}>{msg.text}</div> : null}
      {waiting.length ? (
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>Team</th>
                <th>Leaves</th>
                <th>Comes in</th>
                <th>Reason</th>
                <th>Asked</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {waiting.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.team.code} {r.team.name}
                  </td>
                  <td>
                    {r.leaves ?? '—'}{' '}
                    <span className="small muted">
                      (Player {r.slot}
                      {r.slot === 1 ? ', captain' : ''})
                    </span>
                  </td>
                  <td>
                    <b>{r.player.ign}</b>
                    <br />
                    <span className="small muted">
                      UID {r.player.uid} · {r.player.mobile}
                      {r.player.email ? ` · ${r.player.email}` : ''}
                    </span>
                  </td>
                  <td className="small">{r.reason ?? '—'}</td>
                  <td className="small">{new Date(r.createdAt).toLocaleString('en-IN')}</td>
                  <td>
                    <div className="row">
                      <button
                        type="button"
                        className="btn small green"
                        onClick={() => {
                          setAnswer('Approved. Good luck!');
                          setOpen({ r, yes: true });
                        }}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn small ghost"
                        onClick={() => {
                          setAnswer('');
                          setOpen({ r, yes: false });
                        }}
                      >
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="small muted">No open requests.</p>
      )}
      {answered.length ? (
        <p className="small muted" style={{ marginTop: 8 }}>
          Answered: {answered.map((r) => `${r.team.name} → ${r.player.ign} (${r.status.toLowerCase()})`).join(' · ')}
        </p>
      ) : null}
      {open ? (
        <div className="ask-pop" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
          <div className="card">
            <p>
              {open.yes
                ? `Approve ${open.r.player.ign} in place of ${open.r.leaves ?? 'Player ' + open.r.slot} for ${open.r.team.name}?`
                : `Reject this request from ${open.r.team.name}?`}
            </p>
            <label>
              {open.yes ? 'Message to the team (optional)' : 'Tell the team why'}
              <input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={255} autoFocus />
            </label>
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn ghost" onClick={() => setOpen(null)}>
                Cancel
              </button>
              <button type="button" className={`btn ${open.yes ? 'green' : 'red'}`} disabled={busy} onClick={decide}>
                {open.yes ? 'Approve' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Admin: edit a team's name and players (demo #/admin/team/<id>), resend its login, or delete it for good. */
export function TeamEditor({ team, onClose, onChanged }: { team: AdminTeam; onClose: () => void; onChanged: (text: string) => void }) {
  const [ask, setAsk] = useState<'delete' | 'login' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function act(kind: 'delete' | 'login') {
    setAsk(null);
    setErr(null);
    try {
      if (kind === 'delete') {
        await api(`/admin/teams/${team.id}`, { method: 'DELETE' });
        onChanged(`${team.code} ${team.name} was deleted.`);
        onClose();
      } else {
        const r = await api<{ to: string }>(`/admin/teams/${team.id}/send-login`, { method: 'POST' });
        onChanged(`Login email queued for ${r.to}.`);
      }
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>
          Edit {team.code} {team.name}
        </h2>
        <div className="row">
          <StatusBadge status={team.status} />
          <button type="button" className="btn ghost small" onClick={() => setAsk('login')}>
            {team.hasPassword ? 'Email a new login link' : 'Email login'}
          </button>
          <button type="button" className="btn red small" onClick={() => setAsk('delete')}>
            Delete team
          </button>
          <button type="button" className="btn ghost small" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <p className="small muted">
        {team.hasPassword ? 'The team has set its own password.' : 'The team has not set its password yet.'}{' '}
        {`The ${team.manager ? 'manager and the captain' : 'captain'} ${team.waOptIn ? (team.manager ? 'get' : 'gets') + ' WhatsApp updates.' : 'did not ask for WhatsApp updates.'}`}
      </p>
      {err ? <div className="errors">{err}</div> : null}
      <TeamForm
        key={team.id}
        edit
        loginLink={false}
        initial={toPayload(team.name, team.members, team.manager)}
        submitLabel="Save team"
        onSubmit={async (payload) => {
          await api(`/admin/teams/${team.id}`, { method: 'PATCH', json: payload });
          onChanged(`${team.code} saved.`);
          onClose();
        }}
      />
      {ask === 'delete' ? (
        <Ask
          msg={`Delete ${team.name} (${team.code}) for good? Its group places, results, check-ins and complaints go too. This cannot be undone.`}
          onYes={() => act('delete')}
          onNo={() => setAsk(null)}
        />
      ) : ask === 'login' ? (
        <Ask msg={team.manager ? `Email new login links to the manager (${team.manager.email}) and the captain (${team.loginEmail})?` : `Email a new login link to ${team.loginEmail}?`} onYes={() => act('login')} onNo={() => setAsk(null)} />
      ) : null}
    </div>
  );
}

/** Splits CSV text into rows (quoted fields with commas, "" and new lines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') ((f += '"'), i++);
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') (row.push(f), (f = ''));
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += ch;
  }
  if (f || row.length) (row.push(f), rows.push(row));
  return rows;
}

/**
 * Admin → Teams → "Import Google Form CSV" (demo act=import). Columns: [Timestamp,] Team name, then for each of
 * the 4 players: In Game Name, Mobile, Email, UID. Every row is checked like the registration form.
 */
export function ImportCsv({ tournamentId, onDone }: { tournamentId: string; onDone: (ok: boolean, text: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const rows = parseCsv(await file.text())
        .slice(1)
        .map((r, i) => ({ r, row: i + 2 }))
        .filter((x) => x.r.some((c) => c.trim()))
        .map(({ r, row }) => {
          const c = /\d{1,2}\/\d{1,2}\/\d{4}/.test(r[0] ?? '') ? r.slice(1) : r;
          return {
            row,
            team: {
              name: (c[0] ?? '').trim(),
              players: [0, 1, 2, 3].map((k) => ({
                ign: (c[1 + k * 4] ?? '').trim(),
                mobile: (c[2 + k * 4] ?? '').replace(/\D/g, '').slice(-10),
                email: (c[3 + k * 4] ?? '').trim().toLowerCase(),
                uid: (c[4 + k * 4] ?? '').replace(/\D/g, ''),
              })),
            },
          };
        });
      if (!rows.length) return onDone(false, 'The file has no team rows.');
      let imported = 0;
      const skipped: string[] = [];
      // Batches of 100 rows keep each request well under the API's 200 KB limit.
      for (let i = 0; i < rows.length; i += 100) {
        const r = await api<{ imported: number; skipped: string[] }>(`/admin/tournaments/${tournamentId}/teams/import`, {
          method: 'POST',
          json: { rows: rows.slice(i, i + 100) },
        });
        imported += r.imported;
        skipped.push(...r.skipped);
      }
      onDone(
        !skipped.length,
        `${imported} team${imported === 1 ? '' : 's'} imported${skipped.length ? `, ${skipped.length} skipped: ${skipped.slice(0, 20).join(' · ')}` : '.'}`,
      );
    } catch (e) {
      onDone(false, e instanceof ApiError ? e.message : 'Could not read the file.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <label className="btn ghost small" style={{ margin: 0 }} title="Columns: Team name, then for each player: In Game Name, Mobile, Email, UID">
      {busy ? 'Importing…' : 'Import Google Form CSV'}
      <input
        type="file"
        accept=".csv,text/csv"
        hidden
        disabled={busy}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </label>
  );
}

/** Settings → Demo data (demo site): only shown when the API has DEMO_TOOLS=true. */
export function DemoData({ tournamentId, onChanged }: { tournamentId: string; onChanged: () => void }) {
  const { data: status } = useAuthed<{ on: boolean }>('/admin/demo-tools');
  const { data: comp, reload } = useAuthed<{ stages: Array<{ id: string; name: string; status: string }> }>(
    status?.on ? `/admin/tournaments/${tournamentId}/competition` : null,
  );
  const [count, setCount] = useState(252);
  const [stage, setStage] = useState('');
  const [ask, setAsk] = useState<'reset' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!status?.on) return null;
  const live = (comp?.stages ?? []).filter((s) => s.status === 'published');

  async function go(path: string, body: unknown, done: (r: Record<string, number>) => string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<Record<string, number>>(path, { method: 'POST', json: body });
      setMsg({ ok: true, text: done(r) });
      reload();
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Demo data</h2>
      <p className="small muted">For testing only. Sample teams have fake emails and get no emails or WhatsApp messages.</p>
      {msg ? <div className={msg.ok ? 'notice' : 'errors'}>{msg.text}</div> : null}
      <div className="row" style={{ marginBottom: 10 }}>
        <input
          type="number"
          min={1}
          max={600}
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          style={{ width: 90 }}
          aria-label="How many teams"
        />
        <button
          type="button"
          className="btn small"
          disabled={busy}
          onClick={() => go(`/admin/tournaments/${tournamentId}/demo/sample-teams`, { count }, (r) => `${r.added} sample teams added (approved).`)}
        >
          Load sample teams
        </button>
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <select value={stage} onChange={(e) => setStage(e.target.value)} style={{ maxWidth: 240 }} aria-label="Stage">
          <option value="">Choose a published stage…</option>
          {live.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn small"
          disabled={busy || !stage}
          onClick={() => go(`/admin/stages/${stage}/demo/simulate`, {}, (r) => `${r.simulated} matches got random results (approved).`)}
        >
          Simulate results
        </button>
      </div>
      <button type="button" className="btn red small" disabled={busy} onClick={() => setAsk('reset')}>
        Reset everything
      </button>
      {ask ? (
        <Ask
          msg="Delete ALL teams, stages and results and start empty? Registration opens again. This cannot be undone."
          onYes={() => {
            setAsk(null);
            void go(`/admin/tournaments/${tournamentId}/demo/reset`, {}, () => 'Reset: everything deleted, registration is open.');
          }}
          onNo={() => setAsk(null)}
        />
      ) : null}
    </div>
  );
}
