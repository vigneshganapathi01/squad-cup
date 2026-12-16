'use client';
import { FormEvent, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { CGroup, CMatch, Competition, CStage, matchPoints, RESULT_LABEL, statusText, when } from '@/lib/competition';
import { IMAGE_TYPES, uploadShot } from '@/lib/upload';
import { Ask } from './ask';
import { MatchShots } from './private-shot';

type Item = { st: CStage; g: CGroup; m: CMatch };
const done = (m: CMatch) => m.resultStatus === 'APPROVED' || m.resultStatus === 'SKIPPED';

function useCompetition(tournamentId: string) {
  const [c, setC] = useState<Competition | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  async function run(path: string, method: string, json?: unknown, okText?: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await api<Competition | { queued: number } | { ok: boolean }>(path, { method, json });
      if ('stages' in r) setC(r);
      if (okText) setMsg('queued' in r ? `${r.queued} message(s) queued. ${okText}` : okText);
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Something went wrong.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!loaded) {
    setLoaded(true);
    void run(`/admin/tournaments/${tournamentId}/competition`, 'GET');
  }
  /** Uploads the chosen screenshots first, then saves the results (the server wants the screenshots to be there). */
  async function saveResults(matchId: string, body: object, files: File[], okText: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      for (const f of files) await uploadShot(matchId, f);
    } catch (e) {
      setErr(`Screenshot not uploaded, results not saved. ${e instanceof ApiError ? e.message : ''}`);
      setC(await api<Competition>(`/admin/tournaments/${tournamentId}/competition`).catch(() => c));
      setBusy(false);
      return false;
    }
    const ok = await run(`/admin/matches/${matchId}/results`, 'PUT', body, okText);
    // The files are saved even when the results were refused: show them, so they are not uploaded twice.
    if (!ok && files.length) setC(await api<Competition>(`/admin/tournaments/${tournamentId}/competition`).catch(() => c));
    return ok;
  }
  async function dropShot(matchId: string, id: string) {
    if (await run(`/admin/matches/${matchId}/screenshots/${id}`, 'DELETE')) void run(`/admin/tournaments/${tournamentId}/competition`, 'GET', undefined, 'Screenshot deleted.');
  }
  return { c, err, msg, busy, run, saveResults, dropShot };
}

/** Admin / room creator → Room panel (old site viewRoom): match queue, check-in, room details, live, results entry. */
export function AdminRoom({ tournamentId, canApprove }: { tournamentId: string; canApprove: boolean }) {
  const { c, err, msg, busy, run, saveResults, dropShot } = useCompetition(tournamentId);
  const [sel, setSel] = useState<string | null>(null);
  if (!c) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  const live = c.stages.filter((s) => s.status === 'published');
  const all: Item[] = live.flatMap((st) => st.groups.flatMap((g) => g.matches.map((m) => ({ st, g, m }))));
  // Cancelled matches stay at the end of the list, so they can get a new time.
  const queue = all
    .filter((x) => !done(x.m) || x.m.cancelReason)
    .sort((a, b) => Number(!!a.m.cancelReason) - Number(!!b.m.cancelReason) || (a.m.scheduledAt ?? '').localeCompare(b.m.scheduledAt ?? '') || a.g.label.localeCompare(b.g.label));
  const cur = all.find((x) => x.m.id === sel) ?? queue[0];
  if (!live.length)
    return (
      <>
        <h1>Room panel</h1>
        <p className="muted">No published stage with matches right now. Publish a stage on Stages &amp; groups.</p>
      </>
    );
  if (!cur)
    return (
      <>
        <h1>Room panel</h1>
        <p className="muted">All {live.map((x) => x.name).join(', ')} matches have published results. Approve the qualifiers on Stages &amp; groups.</p>
      </>
    );
  const { st, g, m } = cur;
  const prev = g.matches.filter((x) => x.no < m.no && x.room).pop();
  return (
    <>
      <h1>Room panel</h1>
      <p className="sub">
        {live.map((x) => x.name).join(' · ')} · {queue.filter((x) => !x.m.cancelReason).length} matches left{' '}
        {live.map((x) => (
          <button
            key={x.id}
            type="button"
            className="btn ghost small"
            disabled={busy}
            title="Queues a WhatsApp reminder for the next match of every group (WhatsApp page)"
            onClick={() => run(`/admin/stages/${x.id}/remind`, 'POST', undefined, 'Reminders are on the WhatsApp page, ready to send.')}
          >
            Remind {live.length > 1 ? x.name : 'teams'} of the next match
          </button>
        ))}
      </p>
      {err ? <div className="errors">{err}</div> : null}
      {msg ? <div className="notice">{msg}</div> : null}
      <div className="grid g3">
        <div className="card" style={{ maxHeight: 560, overflow: 'auto' }}>
          <h3>Match queue</h3>
          {queue.slice(0, 120).map((x) => (
            <a
              key={x.m.id}
              href={`#m-${x.m.id}`}
              onClick={(e) => {
                e.preventDefault();
                setSel(x.m.id);
              }}
              className="row between"
              style={{ textDecoration: 'none', padding: '6px 8px', borderRadius: 8, background: x.m.id === m.id ? 'var(--panel2)' : undefined }}
            >
              <span>
                {live.length > 1 ? <span className="muted small">{x.st.name} </span> : null}
                {gLabel(x.g)} · {x.st.kind === 'cs' ? 'Game' : 'Match'} {x.m.no}
              </span>
              <span className="small muted">
                {when(x.m.scheduledAt)} · {x.m.resultStatus === 'SUBMITTED' ? 'waiting' : statusText(x.m)}
              </span>
            </a>
          ))}
        </div>
        <div className="card" style={{ gridColumn: 'span 2' }}>
          <div className="row between">
            <h3 style={{ margin: 0 }}>
              {st.name} · {gLabel(g)} · {st.kind === 'cs' ? `Game ${m.no} of up to ${st.bestOf ?? 1}` : `Match ${m.no} · ${m.map}`} · {when(m.scheduledAt)}
            </h3>
            <span className={`badge ${m.status === 'LIVE' ? 'b-bad b-live' : 'b-warn'}`}>
              {m.resultStatus !== 'NONE' && !m.cancelReason ? RESULT_LABEL[m.resultStatus] : statusText(m)}
            </span>
          </div>
          <div className="row" style={{ margin: '8px 0 12px' }}>
            {m.status === 'SCHEDULED' ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => run(`/admin/matches/${m.id}`, 'PATCH', { status: 'CHECKIN' }, 'Check-in is open.')}
              >
                Open check-in
              </button>
            ) : null}
            {m.status === 'SCHEDULED' || m.status === 'CHECKIN' ? <RoomForm m={m} prev={prev} busy={busy} run={run} /> : null}
            {m.room ? (
              <span className="small">
                Room <b>{m.room.roomId}</b> / <b>{m.room.roomPassword}</b>{' '}
                {m.room.releasedAt ? 'released to teams' : 'saved (teams see it 15 minutes before the start)'}
              </span>
            ) : null}
            {m.status === 'CHECKIN' || m.status === 'LIVE' ? (
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                title="Marks every team of this match as checked in (for example after they confirmed on a call)"
                onClick={() => run(`/admin/matches/${m.id}/checkin-all`, 'POST', undefined, 'All teams are checked in.')}
              >
                Check in all teams
              </button>
            ) : null}
            {m.status === 'CHECKIN' && m.room ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => run(`/admin/matches/${m.id}`, 'PATCH', { status: 'LIVE' }, 'Match is LIVE.')}
              >
                Mark LIVE
              </button>
            ) : null}
            {m.status === 'LIVE' ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                title="The match is over. Teams no longer see the room; enter the results below."
                onClick={() => run(`/admin/matches/${m.id}`, 'PATCH', { status: 'DONE' }, 'Match completed. Enter the results below.')}
              >
                Mark completed
              </button>
            ) : null}
          </div>
          {m.cancelReason ? (
            <div className="errors">
              <b>This match is cancelled.</b> Reason: {m.cancelReason}. It does not count. Give it a new time to play it after all.
            </div>
          ) : null}
          {m.resultStatus === 'NONE' || m.cancelReason ? (
            <ChangeMatch key={m.id + m.scheduledAt + m.status} m={m} busy={busy} canCancel={canApprove && st.kind !== 'cs' && !m.cancelReason} teams={g.teams.length} run={run} />
          ) : null}
          {m.resultStatus === 'SUBMITTED' && canApprove ? (
            <div className="notice">
              Results are waiting for approval.{' '}
              <button
                type="button"
                className="btn green small"
                disabled={busy}
                onClick={() => run(`/admin/matches/${m.id}/decision`, 'POST', { decision: 'APPROVE' }, 'Results published.')}
              >
                Approve
              </button>
            </div>
          ) : null}
          {m.cancelReason ? null : st.kind === 'cs' ? (
            <CsForm key={m.id + m.resultStatus} g={g} m={m} busy={busy} canApprove={canApprove} save={saveResults} dropShot={dropShot} />
          ) : (
            <ResultsForm key={m.id + m.resultStatus} g={g} m={m} busy={busy} canApprove={canApprove} save={saveResults} dropShot={dropShot} />
          )}
        </div>
      </div>
    </>
  );
}

const inputTime = (iso: string | null) => new Date((iso ? new Date(iso).getTime() : Date.now()) + 330 * 60_000).toISOString().slice(0, 16);

/** "Move match" and "Cancel match": both tell every team of the match why, by email and WhatsApp. */
function ChangeMatch({
  m,
  busy,
  canCancel,
  teams,
  run,
}: {
  m: CMatch;
  busy: boolean;
  canCancel: boolean;
  teams: number;
  run: (p: string, me: string, j?: unknown, ok?: string) => Promise<boolean>;
}) {
  const [at, setAt] = useState(inputTime(m.scheduledAt));
  const [reason, setReason] = useState('');
  const [ask, setAsk] = useState(false);
  const ready = reason.trim().length >= 3;
  const told = `The ${teams} teams get a message.`;
  return (
    <details style={{ marginBottom: 12 }} open={!!m.cancelReason}>
      <summary>{m.cancelReason ? 'Give this match a new time' : canCancel ? 'Move or cancel this match' : 'Move this match'}</summary>
      <div className="row" style={{ marginTop: 8, alignItems: 'flex-end' }}>
        <label className="small">
          New time (IST)
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </label>
        <label className="small" style={{ flex: '1 1 220px' }}>
          Reason (the teams see it)
          <input value={reason} maxLength={200} placeholder="For example: server issue in the room" onChange={(e) => setReason(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn"
          disabled={busy || !ready || !at}
          onClick={() => run(`/admin/matches/${m.id}/move`, 'POST', { at: new Date(`${at}:00+05:30`).toISOString(), reason }, `Match moved. ${told}`)}
        >
          Move match
        </button>
        {canCancel ? (
          <button type="button" className="btn red" disabled={busy || !ready} onClick={() => setAsk(true)}>
            Cancel match
          </button>
        ) : null}
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>
        {told} Check-in and the room start again for the new time.{canCancel ? ' A cancelled match does not count in the standings.' : ''}
      </p>
      {ask ? (
        <Ask
          msg={`Cancel this match? It will not count in the standings. ${told}`}
          onNo={() => setAsk(false)}
          onYes={() => {
            setAsk(false);
            void run(`/admin/matches/${m.id}/cancel`, 'POST', { reason }, `Match cancelled. ${told}`);
          }}
        />
      ) : null}
    </details>
  );
}

type SaveResults = (matchId: string, body: object, files: File[], okText: string) => Promise<boolean>;

/** Result screenshots of a match: the saved ones, and the files to send with the results. Needed once (demo rule). */
function useShots(m: CMatch, canApprove: boolean, dropShot: (matchId: string, id: string) => void): { ui: ReactNode; files: File[]; ready: boolean; noShots: boolean } {
  const [files, setFiles] = useState<File[]>([]);
  const [none, setNone] = useState(false);
  const saved = m.shots ?? [];
  const needed = m.resultStatus !== 'APPROVED' && !saved.length;
  return {
    files,
    noShots: none,
    ready: !needed || !!files.length || none,
    ui: (
      <div style={{ marginTop: 10 }}>
        <label htmlFor={`shots-${m.id}`}>Screenshots of the result {needed ? '(required)' : ''}</label>
        <MatchShots matchId={m.id} shots={saved} onDrop={(id) => dropShot(m.id, id)} />
        {saved.length < 4 ? (
          <input
            id={`shots-${m.id}`}
            type="file"
            accept={IMAGE_TYPES}
            multiple
            onChange={(e) => setFiles([...(e.target.files ?? [])].slice(0, 4 - saved.length))}
          />
        ) : null}
        {needed && canApprove && !files.length ? (
          <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={none} onChange={(e) => setNone(e.target.checked)} /> There is no screenshot (this is noted in the activity log)
          </label>
        ) : null}
      </div>
    ),
  };
}

function RoomForm({
  m,
  prev,
  busy,
  run,
}: {
  m: CMatch;
  prev?: CMatch;
  busy: boolean;
  run: (p: string, me: string, j?: unknown, ok?: string) => Promise<boolean>;
}) {
  const [release, setRelease] = useState(false);
  const [filled, setFilled] = useState(false);
  const idRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  function useSame() {
    if (!prev?.room || !idRef.current || !pwRef.current) return;
    idRef.current.value = prev.room.roomId;
    pwRef.current.value = prev.room.roomPassword;
    setFilled(true);
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    void run(
      `/admin/matches/${m.id}/room`,
      'PUT',
      { roomId: String(fd.get('roomId')), roomPassword: String(fd.get('roomPassword')), release },
      release ? 'Room released to teams.' : 'Room saved.',
    );
  }
  return (
    <form className="row" onSubmit={save} key={m.id}>
      <input ref={idRef} name="roomId" placeholder="Room ID" style={{ width: 130 }} required defaultValue={m.room?.roomId ?? ''} />
      <input ref={pwRef} name="roomPassword" placeholder="Password" style={{ width: 110 }} required defaultValue={m.room?.roomPassword ?? ''} />
      <label className="small">
        <input type="checkbox" checked={release} onChange={(e) => setRelease(e.target.checked)} /> Show to teams now
      </label>
      <button className="btn" disabled={busy}>
        {m.room ? 'Update room' : 'Save room'}
      </button>
      {prev?.room && !m.room ? (
        <button type="button" className="btn ghost small" onClick={useSame}>
          Use same room as Match {prev.no}
        </button>
      ) : null}
      {filled ? <span className="small muted">Filled from Match {prev?.no}. Click Save room to keep it.</span> : null}
    </form>
  );
}

/** Positions and kills for every team of the group (old site results form / viewMatchPoints). */
const gLabel = (g: CGroup) => (g.kind === 'lobby' ? `Lobby ${g.name}` : g.name);

/** ClashSquad game (old site csGame): rounds won (the winner reaches 4) and kills for both teams. */
function CsForm({
  g,
  m,
  busy,
  canApprove,
  save: saveResults,
  dropShot,
}: {
  g: CGroup;
  m: CMatch;
  busy: boolean;
  canApprove: boolean;
  save: SaveResults;
  dropShot: (matchId: string, id: string) => void;
}) {
  const shots = useShots(m, canApprove, dropShot);
  const existing = new Map(m.results.map((r) => [r.teamId, r]));
  const [rows, setRows] = useState(() =>
    g.teams.map((t) => ({ teamId: t.id, name: t.name, rounds: String(existing.get(t.id)?.rounds ?? ''), kills: String(existing.get(t.id)?.kills ?? 0) })),
  );
  const locked = m.resultStatus === 'APPROVED' && !canApprove;
  const set = (i: number, k: 'rounds' | 'kills', v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const winner = rows.filter((r) => r.rounds === '4');
  function save(approve: boolean) {
    const results = rows.map((r) => ({ teamId: r.teamId, rounds: Number(r.rounds) || 0, kills: Math.max(0, Number(r.kills) || 0) }));
    void saveResults(m.id, { results, approve, noShots: shots.noShots }, shots.files, approve ? 'Game result published.' : 'Game result sent for approval.');
  }
  return (
    <>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Team</th>
              <th>Checked in</th>
              <th>Rounds won (0–4)</th>
              <th>Kills</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.teamId}>
                <td>
                  {r.name} {winner.length === 1 && winner[0] === r ? '🏆' : null}
                </td>
                <td>{m.checkins?.includes(r.teamId) ? '✅' : '—'}</td>
                <td>
                  <select
                    aria-label={`Rounds won by ${r.name}`}
                    value={r.rounds}
                    disabled={locked}
                    onChange={(e) => set(i, 'rounds', e.target.value)}
                    style={{ width: 80 }}
                  >
                    <option value="">–</option>
                    {[0, 1, 2, 3, 4].map((k) => (
                      <option key={k} value={String(k)}>
                        {k}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    aria-label={`Kills of ${r.name}`}
                    type="number"
                    min={0}
                    max={99}
                    value={r.kills}
                    disabled={locked}
                    onChange={(e) => set(i, 'kills', e.target.value)}
                    style={{ width: 80 }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {locked ? <MatchShots matchId={m.id} shots={m.shots ?? []} /> : shots.ui}
      {!locked ? (
        <div className="row" style={{ marginTop: 10 }}>
          {canApprove ? (
            <button type="button" className="btn" disabled={busy || winner.length !== 1 || !shots.ready} onClick={() => save(true)}>
              {m.resultStatus === 'APPROVED' ? 'Save correction' : 'Publish result'}
            </button>
          ) : null}
          {m.resultStatus !== 'APPROVED' ? (
            <button type="button" className={`btn ${canApprove ? 'ghost' : ''}`} disabled={busy || winner.length !== 1 || !shots.ready} onClick={() => save(false)}>
              Submit for approval
            </button>
          ) : null}
          <span className="small muted">Exactly one team wins 4 rounds. Once a team has won the pair, its remaining games are skipped.</span>
        </div>
      ) : null}
    </>
  );
}

function ResultsForm({
  g,
  m,
  busy,
  canApprove,
  save: saveResults,
  dropShot,
}: {
  g: CGroup;
  m: CMatch;
  busy: boolean;
  canApprove: boolean;
  save: SaveResults;
  dropShot: (matchId: string, id: string) => void;
}) {
  const shots = useShots(m, canApprove, dropShot);
  const existing = new Map(m.results.map((r) => [r.teamId, r]));
  const [rows, setRows] = useState(() =>
    g.teams.map((t) => {
      const r = existing.get(t.id);
      return { teamId: t.id, name: t.name, place: r && !r.noShow ? String(r.place) : '', kills: String(r?.kills ?? 0), noShow: r ? r.noShow : false };
    }),
  );
  const locked = m.resultStatus === 'APPROVED' && !canApprove;
  function set(i: number, k: 'place' | 'kills' | 'noShow', v: string | boolean) {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  }
  function save(approve: boolean) {
    const results = rows
      .filter((r) => r.noShow || r.place)
      .map((r) => (r.noShow ? { teamId: r.teamId, noShow: true } : { teamId: r.teamId, place: Number(r.place), kills: Math.max(0, Number(r.kills) || 0) }));
    void saveResults(m.id, { results, approve, noShots: shots.noShots }, shots.files, approve ? 'Results published. Standings updated.' : 'Results sent for approval.');
  }
  const taken = new Set(rows.filter((r) => !r.noShow && r.place).map((r) => r.place));
  return (
    <>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Slot</th>
              <th>Team</th>
              <th>Checked in</th>
              <th>Position</th>
              <th>Kills</th>
              <th>No-show</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.teamId}>
                <td>{i + 1}</td>
                <td>{r.name}</td>
                <td>{m.checkins?.includes(r.teamId) ? '✅' : '—'}</td>
                <td>
                  <select
                    aria-label={`Position of ${r.name}`}
                    value={r.place}
                    disabled={locked || r.noShow}
                    onChange={(e) => set(i, 'place', e.target.value)}
                    style={{ width: 80 }}
                  >
                    <option value="">–</option>
                    {g.teams.map((_, k) => (
                      <option key={k} value={String(k + 1)} disabled={taken.has(String(k + 1)) && r.place !== String(k + 1)}>
                        {k + 1}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    aria-label={`Kills of ${r.name}`}
                    type="number"
                    min={0}
                    max={99}
                    value={r.kills}
                    disabled={locked || r.noShow}
                    onChange={(e) => set(i, 'kills', e.target.value)}
                    style={{ width: 80 }}
                  />
                </td>
                <td>
                  <input
                    aria-label={`${r.name} did not play`}
                    type="checkbox"
                    checked={r.noShow}
                    disabled={locked}
                    onChange={(e) => set(i, 'noShow', e.target.checked)}
                  />
                </td>
                <td>
                  <b>{r.noShow || !r.place ? 0 : matchPoints(Number(r.place), Number(r.kills))}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {locked ? <MatchShots matchId={m.id} shots={m.shots ?? []} /> : shots.ui}
      {!locked ? (
        <div className="row" style={{ marginTop: 10 }}>
          {canApprove ? (
            <button type="button" className="btn" disabled={busy || !shots.ready} onClick={() => save(true)}>
              {m.resultStatus === 'APPROVED' ? 'Save correction' : 'Publish results'}
            </button>
          ) : null}
          {m.resultStatus !== 'APPROVED' ? (
            <button type="button" className={`btn ${canApprove ? 'ghost' : ''}`} disabled={busy || !shots.ready} onClick={() => save(false)}>
              Submit for approval
            </button>
          ) : null}
          <span className="small muted">Teams with no position are saved as no-shows. Results from screenshots: Upload screenshots.</span>
        </div>
      ) : null}
    </>
  );
}

/** Admin → Results to approve (old site viewResults), plus every published result for corrections. */
export function AdminResults({ tournamentId, openMatch = null }: { tournamentId: string; openMatch?: string | null }) {
  const { c, err, msg, busy, run, saveResults, dropShot } = useCompetition(tournamentId);
  const [ask, setAsk] = useState<null | { text: string; f: () => void }>(null);
  const [open, setOpen] = useState<string | null>(openMatch);
  if (!c) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  const all: Item[] = c.stages.filter((s) => s.status !== 'draft').flatMap((st) => st.groups.flatMap((g) => g.matches.map((m) => ({ st, g, m }))));
  const waiting = all.filter((x) => x.m.resultStatus === 'SUBMITTED');
  const published = all.filter((x) => x.m.resultStatus === 'APPROVED' && x.st.status === 'published');
  const table = (x: Item) => (
    <div className="tw">
      <table>
        <thead>
          <tr>
            <th>Team</th>
            <th>{x.st.kind === 'cs' ? 'Rounds' : 'Pos'}</th>
            <th>Kills</th>
            <th>{x.st.kind === 'cs' ? '' : 'Pts'}</th>
          </tr>
        </thead>
        <tbody>
          {x.m.results.map((r) => (
            <tr key={r.teamId}>
              <td>{r.team.name}</td>
              <td>{r.noShow ? 'No-show' : x.st.kind === 'cs' ? r.rounds : r.place}</td>
              <td>{r.noShow ? 0 : r.kills}</td>
              <td>{x.st.kind === 'cs' ? (r.rounds === 4 ? 'Won' : '') : r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <h1>Results to approve</h1>
      <p className="sub">Check against the screenshots, then approve. Approved results appear on the standings.</p>
      {err ? <div className="errors">{err}</div> : null}
      {msg ? <div className="notice">{msg}</div> : null}
      {waiting.length ? (
        <div className="row" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="btn green small"
            disabled={busy}
            onClick={() =>
              setAsk({
                text: `Approve all ${waiting.length} results?`,
                f: async () => {
                  for (const x of waiting) if (!(await run(`/admin/matches/${x.m.id}/decision`, 'POST', { decision: 'APPROVE' }))) break;
                },
              })
            }
          >
            Approve all {waiting.length}
          </button>
        </div>
      ) : (
        <p className="muted">Nothing waiting.</p>
      )}
      <div className="grid g2">
        {waiting.map((x) => (
          <div key={x.m.id} className="card">
            <h3>
              {x.st.name} · {gLabel(x.g)} · {x.st.kind === 'cs' ? 'Game' : 'Match'} {x.m.no}
            </h3>
            {table(x)}
            {x.m.shots?.length ? <MatchShots matchId={x.m.id} shots={x.m.shots} /> : <p className="small muted">Screenshots: none</p>}
            <div className="row" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="btn green small"
                disabled={busy}
                onClick={() => run(`/admin/matches/${x.m.id}/decision`, 'POST', { decision: 'APPROVE' }, 'Approved.')}
              >
                Approve
              </button>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => run(`/admin/matches/${x.m.id}/decision`, 'POST', { decision: 'REJECT' }, 'Sent back to the room creator.')}
              >
                Send back
              </button>
            </div>
          </div>
        ))}
      </div>
      {published.length ? (
        <>
          <h2>Published results (running stages)</h2>
          <p className="small muted">Open one to correct positions or kills. Standings update at once.</p>
          {published.map((x) => (
            <details
              key={x.m.id}
              ref={x.m.id === openMatch ? (el) => el?.scrollIntoView({ block: 'center' }) : undefined}
              open={open === x.m.id} onToggle={(e) => (e.currentTarget.open ? setOpen(x.m.id) : open === x.m.id && setOpen(null))}>
              <summary>
                {x.st.name} · {gLabel(x.g)} · {x.st.kind === 'cs' ? 'Game' : 'Match'} {x.m.no}
              </summary>
              {open === x.m.id ? (
                x.st.kind === 'cs' ? (
                  <CsForm key={x.m.id + x.m.results.length} g={x.g} m={x.m} busy={busy} canApprove save={saveResults} dropShot={dropShot} />
                ) : (
                  <ResultsForm key={x.m.id + x.m.results.length} g={x.g} m={x.m} busy={busy} canApprove save={saveResults} dropShot={dropShot} />
                )
              ) : null}
            </details>
          ))}
        </>
      ) : null}
      {ask ? (
        <Ask
          msg={ask.text}
          onNo={() => setAsk(null)}
          onYes={() => {
            const f = ask.f;
            setAsk(null);
            f();
          }}
        />
      ) : null}
    </>
  );
}
