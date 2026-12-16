'use client';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { LANE, scoreOf, type Competition, type CStage } from '@/lib/competition';
import { Ask } from './ask';
import { BracketEditor } from './admin-bracket';

/** Admin → Stages & groups (old site viewStages): bracket format, generate, adjust groups, publish, approve qualifiers. */
export function AdminStages({
  tournamentId,
  slots,
  wildCards,
  onSaved,
}: {
  tournamentId: string;
  slots: number;
  wildCards: number;
  onSaved: () => void;
}) {
  const [c, setC] = useState<Competition | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ text: string; run: () => void } | null>(null);
  const [loaded, setLoaded] = useState(false);

  async function run(path: string, method: string, json?: unknown, done?: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await api<Competition | { queued: number }>(path, { method, json });
      if ('stages' in r) setC(r);
      if (done) setMsg('queued' in r ? `${r.queued} message(s) queued. ${done}` : done);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }
  if (!loaded) {
    setLoaded(true);
    void run(`/admin/tournaments/${tournamentId}/competition`, 'GET');
  }
  if (!c) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;

  const next = c.stages.length;
  const cur: CStage | undefined = c.stages[c.stages.length - 1];
  const nextPlan = c.plan[next];
  const tpl = !!c.format.template;
  // Template lanes run side by side: a stage only waits for the stages feeding it (the server checks).
  const canGenerate = !!nextPlan && (tpl || !cur || cur.status === 'done');
  const open = c.stages.filter((s) => s.status !== 'done' || s === cur);
  const confirm = (text: string, f: () => void) => setAsk({ text, run: f });
  const feeding = nextPlan?.from?.map((k) => c.stages.find((s) => s.tpl === k)?.qualified.length ?? 0).reduce((a, b) => a + b, 0) ?? 0;

  return (
    <>
      <h1>Stages &amp; groups</h1>
      <p className="sub">
        {slots} slots · {wildCards} Wild Card places · {c.approvedSlotTeams ?? 0} approved teams · {c.wildCardsWaiting ?? 0} Wild Cards not placed yet
      </p>
      {err ? <div className="errors">{err}</div> : null}
      {msg ? <div className="notice">{msg}</div> : null}
      {c.tournament.status !== 'FINISHED' && (c.approvedSlotTeams ?? 0) > 0 ? (
        <p className="small">
          <button
            type="button"
            className="btn ghost small"
            disabled={busy}
            onClick={() =>
              confirm('Send every approved team a reminder that the tournament starts (email, and the WhatsApp queue)?', () =>
                run(`/admin/tournaments/${tournamentId}/remind`, 'POST', undefined, 'Emails go out automatically; WhatsApp messages wait on the WhatsApp page.'),
              )
            }
          >
            Send tournament start reminder
          </button>
        </p>
      ) : null}

      <Roadmap c={c} />
      {!c.stages.some((s) => s.final) ? (
        <BracketEditor
          key={`${c.stages.length}:${JSON.stringify(c.format)}:${slots}:${wildCards}`}
          c={c}
          slots={slots}
          wildCards={wildCards}
          busy={busy}
          onSave={(b, done) => void run(`/admin/tournaments/${tournamentId}/format`, 'PUT', b, done).then(onSaved)}
        />
      ) : null}

      {canGenerate ? (
        <div className="card">
          <h3>Generate {nextPlan.name}</h3>
          <p>
            {tpl
              ? nextPlan.entry === 'slots'
                ? `${nextPlan.entering} approved registered teams (${c.approvedSlotTeams ?? 0} now) → ${nextPlan.units} groups. This closes registration.`
                : nextPlan.entry === 'wc'
                  ? `${nextPlan.entering} approved Wild Card teams (${c.wildCardsWaiting ?? 0} ready) → ${nextPlan.units} ${nextPlan.kind === 'cs' ? 'ClashSquad pairs' : 'groups'}.`
                  : `${feeding} qualifiers from ${(nextPlan.from ?? []).map((k) => c.plan.find((r) => r.key === k)?.name).join(' + ')}${nextPlan.wcJoin ? ` + ${nextPlan.wcJoin} Wild Cards` : ''} → ${nextPlan.units} ${nextPlan.kind === 'cs' ? 'pairs' : 'groups'}.`
              : next === 0
                ? `${c.approvedSlotTeams ?? 0} approved teams → groups of 12, in slot order or random. This closes registration.`
                : `${cur?.qualified.length ?? 0} qualifiers from ${cur?.name}${nextPlan.wcJoin ? ` + ${nextPlan.wcJoin} Wild Cards` : ''}.`}
          </p>
          <div className="row">
            {(next === 0 || nextPlan.entry ? (['sequential', 'random'] as const) : (['seeded', 'random'] as const)).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`btn ${mode === 'random' ? 'ghost' : ''}`}
                disabled={busy}
                onClick={() =>
                  confirm(`Generate ${nextPlan.name} (${mode === 'sequential' ? 'slot order' : mode})?`, () =>
                    run(
                      `/admin/tournaments/${tournamentId}/stages`,
                      'POST',
                      { mode },
                      `${nextPlan.name} generated as a draft. Check the groups, then publish.`,
                    ),
                  )
                }
              >
                {mode === 'sequential' ? 'Generate in slot order' : mode === 'seeded' ? 'Generate seeded (snake)' : 'Generate random'}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {open.map((st) => (
        <StageCard key={st.id} st={st} busy={busy} run={run} confirm={confirm} />
      ))}

      {c.stages.length > open.length ? (
        <>
          <h2>Finished stages</h2>
          <p>
            {c.stages
              .filter((s) => !open.includes(s))
              .map((s, i) => (
                <span key={s.id}>
                  {i ? ' · ' : ''}
                  {s.name} ({s.groups.filter((g) => g.kind !== 'lobby').reduce((a, g) => a + g.teams.length, 0)} → {s.qualified.length})
                </span>
              ))}
          </p>
        </>
      ) : null}
      {ask ? (
        <Ask
          msg={ask.text}
          onNo={() => setAsk(null)}
          onYes={() => {
            const f = ask.run;
            setAsk(null);
            f();
          }}
        />
      ) : null}
    </>
  );
}

function Roadmap({ c }: { c: Competition }) {
  return (
    <div className="card">
      <h3>Roadmap</h3>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Stage</th>
              {c.format.template ? <th>Lane</th> : null}
              <th>Teams</th>
              <th>Groups</th>
              <th>Wild Cards join</th>
              <th>Qualify</th>
              <th>Matches per group</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {c.plan.map((p, i) => {
              const st = c.stages[i];
              return (
                <tr key={i}>
                  <td>
                    <b>{p.name}</b>
                  </td>
                  {c.format.template ? <td className="small">{LANE[p.path ?? 'main']}</td> : null}
                  <td>{p.entering}</td>
                  <td>
                    {p.kind === 'cs'
                      ? `${p.units} pair${p.units === 1 ? '' : 's'}`
                      : p.kind === 'paired'
                        ? `${p.units} groups of ${p.unitSize} (paired lobbies)`
                        : (p.units ?? p.sizes.length)}
                  </td>
                  <td>{(p.entry === 'wc' ? p.entering : p.wcJoin) || '—'}</td>
                  <td>
                    {p.final
                      ? p.kind === 'cs'
                        ? 'Champion (ClashSquad)'
                        : c.format.finalMode === 'rush'
                          ? `Champion Rush (${c.format.rushTarget} pts)`
                          : 'Champion'
                      : p.kind === 'cs'
                        ? `${p.advancing} pair winners`
                        : `${p.advancing} (Top ${p.topN}${p.extra ? ` + ${p.extra} best next` : ''})`}
                  </td>
                  <td>{p.kind === 'cs' ? `Best of ${p.bestOf ?? 1}` : p.matches}</td>
                  <td>
                    {st ? (
                      <span className={`badge ${st.status === 'done' ? 'b-ok' : st.status === 'published' ? 'b-bad b-live' : 'b-warn'}`}>
                        {st.status === 'published' ? 'running' : st.status}
                      </span>
                    ) : (
                      <span className="muted small">not made</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StageCard({
  st,
  busy,
  run,
  confirm,
}: {
  st: CStage;
  busy: boolean;
  run: (path: string, method: string, json?: unknown, done?: string) => Promise<void>;
  confirm: (text: string, f: () => void) => void;
}) {
  const [startDate, setStartDate] = useState('');
  const played = st.groups.flatMap((g) => g.matches).filter((m) => m.resultStatus === 'APPROVED' || m.resultStatus === 'SKIPPED').length;
  const total = st.groups.flatMap((g) => g.matches).length;
  return (
    <div className="card">
      <div className="row between">
        <h3 style={{ margin: 0 }}>
          {st.name}{' '}
          <span className={`badge ${st.status === 'done' ? 'b-ok' : st.status === 'published' ? 'b-bad b-live' : 'b-warn'}`}>
            {st.status === 'published' ? 'running' : st.status}
          </span>
        </h3>
        <span className="small muted">
          {st.kind === 'cs'
            ? `${st.groups.length} pair${st.groups.length === 1 ? '' : 's'} · best of ${st.bestOf ?? 1}`
            : st.kind === 'paired'
              ? `${st.groups.filter((g) => g.kind === 'pool').length} groups${st.status !== 'draft' ? ` · ${st.groups.filter((g) => g.kind === 'lobby').length} lobbies` : ''} · ${st.matchesPerGroup} matches per lobby`
              : `${st.groups.length} group${st.groups.length === 1 ? '' : 's'} · ${st.matchesPerGroup} matches each`}
          {st.status !== 'draft' ? ` · ${played}/${total} results published` : ''}
        </span>
      </div>

      {st.status === 'draft' ? (
        <>
          <p className="small muted">
            Draft: only staff see it. Move teams between {st.kind === 'cs' ? 'pairs' : 'groups'} if needed, then publish. Publishing makes the matches and tells
            every team its group.
            {st.kind === 'paired' ? ' Each pair of groups plays together in one lobby of 12 (A vs B, B vs C, A vs C), one lobby per day.' : ''}
            {st.kind === 'cs' ? ' Each pair plays until one team has won more than half of the games; the rest are skipped.' : ''}
          </p>
          {st.wcTray.length ? (
            <div className="notice">
              {st.wcTray.length} Wild Card team(s) waiting: {st.wcTray.map((t) => t.name).join(', ')}{' '}
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() => run(`/admin/stages/${st.id}/place-wildcards`, 'POST', undefined, 'Wild Cards placed.')}
              >
                Place in the emptiest groups
              </button>
            </div>
          ) : null}
          <div className="row">
            <label className="small">
              First match day <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn green"
              disabled={busy}
              onClick={() =>
                confirm(`Publish ${st.name}? Matches are created and every team is told its group.`, () =>
                  run(`/admin/stages/${st.id}/publish`, 'POST', startDate ? { startDate } : {}, `${st.name} published.`),
                )
              }
            >
              Publish stage
            </button>
            <button
              type="button"
              className="btn red"
              disabled={busy}
              onClick={() =>
                confirm(`Remove the draft ${st.name}? You can generate it again.`, () => run(`/admin/stages/${st.id}`, 'DELETE', undefined, 'Draft removed.'))
              }
            >
              Remove draft
            </button>
          </div>
        </>
      ) : null}

      {st.status === 'published' ? (
        <div className="row" style={{ margin: '8px 0' }}>
          <button
            type="button"
            className="btn green"
            disabled={busy || played < total}
            onClick={() =>
              confirm(
                st.final
                  ? 'Finish the tournament? The final standings become official.'
                  : `Approve the qualifiers of ${st.name}? ${st.toNext} teams go through; everyone is told.`,
                () => run(`/admin/stages/${st.id}/qualify`, 'POST', undefined, st.final ? 'Tournament finished.' : 'Qualifiers approved.'),
              )
            }
          >
            {st.final ? 'Finish tournament' : `Approve ${st.toNext} qualifiers`}
          </button>
          {played < total ? <span className="small muted">{total - played} match(es) still need published results.</span> : null}
        </div>
      ) : null}

      {st.status === 'done' && !st.final ? <p className="small">Qualified: {st.qualified.map((t) => t.name).join(', ')}</p> : null}

      <div className="grid g3">
        {st.groups.map((g) => (
          <div key={g.id} className="card" style={{ padding: 10 }}>
            <b>
              {g.kind === 'lobby' ? `Lobby ${g.name}` : g.name} · {g.teams.length} teams
            </b>
            {g.kind === 'lobby' ? (
              <p className="small muted" style={{ margin: '4px 0' }}>
                {g.matches.length} matches · points count for each team&apos;s own group.
              </p>
            ) : (
              <>
                <table className="small">
                  <tbody>
                    {(st.status === 'draft'
                      ? g.teams.map((t, i) => ({
                          team: t,
                          rank: i + 1,
                          points: null as number | null,
                        }))
                      : g.standings.map((r) => ({
                          team: r.team,
                          rank: r.rank,
                          points: r.points as number | null,
                        }))
                    ).map((r) => {
                      const q = st.status === 'done' && st.qualified.some((x) => x.id === r.team.id);
                      return (
                        <tr key={r.team.id} style={q ? { color: 'var(--green)' } : undefined}>
                          <td>{r.rank}</td>
                          <td>
                            {r.team.name}
                            {r.team.wildCard ? (
                              <span className="badge b-warn" style={{ marginLeft: 4 }}>
                                WC
                              </span>
                            ) : null}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {st.status === 'draft' ? (
                              <select
                                aria-label={`Move ${r.team.name}`}
                                value={g.id}
                                disabled={busy}
                                onChange={(e) =>
                                  run(
                                    `/admin/stages/${st.id}/move`,
                                    'POST',
                                    {
                                      teamId: r.team.id,
                                      groupId: e.target.value === 'tray' ? null : e.target.value,
                                    },
                                    `${r.team.name} moved.`,
                                  )
                                }
                              >
                                {st.groups
                                  .filter((x) => x.kind !== 'lobby')
                                  .map((x) => (
                                    <option key={x.id} value={x.id}>
                                      {x.name}
                                    </option>
                                  ))}
                                {r.team.wildCard ? <option value="tray">Tray</option> : null}
                              </select>
                            ) : (
                              <b>{scoreOf(g.standings.find((x) => x.teamId === r.team.id)!)}</b>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {g.rush?.champion ? <p className="small">🏆 Champion Rush won in match {g.rush.wonIn}</p> : null}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
