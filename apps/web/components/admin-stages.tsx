'use client';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { LANE, PRESETS, scoreOf, TEMPLATES, type Competition, type CStage } from '@/lib/competition';
import { Ask } from './ask';

/** Admin → Stages & groups (old site viewStages): bracket format, generate, adjust groups, publish, approve qualifiers. */
export function AdminStages({ tournamentId, slots, wildCards }: { tournamentId: string; slots: number; wildCards: number }) {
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
  const fmt = (b: object, done: string) => run(`/admin/tournaments/${tournamentId}/format`, 'PUT', b, done);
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
                run(`/admin/tournaments/${tournamentId}/remind`, 'POST', undefined, 'Emails go out automatically; WhatsApp messages wait on the Messages page.'),
              )
            }
          >
            Send tournament start reminder
          </button>
        </p>
      ) : null}

      <Roadmap c={c} />
      {c.stages.length === 0 ? (
        <div className="card">
          <h3>Format</h3>
          <label>
            Roadmap
            <select
              value={c.format.template ?? ''}
              disabled={busy}
              onChange={(e) => {
                const v = e.target.value || null;
                confirm(
                  v
                    ? `Use the ${TEMPLATES.find((x) => x.key === v)?.label} template? Slots and Wild Card places change to the template's numbers.`
                    : 'Go back to the normal bracket (stages of 12-team groups)?',
                  () => fmt({ template: v }, v ? 'Template chosen. Check the numbers below.' : 'Normal bracket.'),
                );
              }}
            >
              <option value="">Normal bracket</option>
              {TEMPLATES.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          {!tpl ? (
            <>
              <p className="small muted" style={{ marginBottom: 6 }}>
                Quick presets fill the bracket from the slots and Wild Card places:
              </p>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {PRESETS.map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    className="btn ghost small"
                    title={x.note}
                    disabled={busy}
                    onClick={() => fmt({ preset: x.key }, `${x.label} preset applied.`)}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      {tpl ? (
        !c.stages.some((s) => s.final) ? (
          <TemplateForm c={c} busy={busy} onSave={(b) => fmt(b, 'Template numbers saved.')} />
        ) : null
      ) : c.stages.length === 0 || !c.stages.some((s) => s.final) ? (
        <FormatForm c={c} busy={busy} onSave={(b) => fmt(b, 'Bracket saved.')} />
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
                      <span className={`badge ${st.status === 'done' ? 'b-ok' : st.status === 'published' ? 'b-live' : 'b-warn'}`}>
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

function FormatForm({ c, busy, onSave }: { c: Competition; busy: boolean; onSave: (b: object) => void }) {
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const nums = (k: string) =>
      String(fd.get(k) ?? '')
        .split(/[ ,→>]+/)
        .map((x) => Number(x.trim()))
        .filter((x) => x > 0);
    const body: Record<string, unknown> = {
      path: nums('path'),
      wcStage: Number(fd.get('wcStage') ?? 0),
      matches: nums('matches'),
      finalMode: fd.get('finalMode') === 'rush' ? 'rush' : 'normal',
      rushTarget: Number(fd.get('rushTarget') || 80),
      firstTime: String(fd.get('firstTime') || '18:00'),
      gapMinutes: Number(fd.get('gapMinutes') || 40),
    };
    const names = String(fd.get('names') ?? '')
      .split(',')
      .map((x) => x.trim());
    if (names.some(Boolean)) body.names = names;
    onSave(body);
  }
  const f = c.format;
  return (
    <form className="card" onSubmit={save}>
      <h3>Bracket</h3>
      <p className="small muted">
        Team counts after Stage 1, each a multiple of 12; the last one is the Grand Final. Stages that already exist keep their numbers.
      </p>
      <div className="grid g2">
        <label>
          Teams in each later stage
          <input name="path" defaultValue={f.path.join(', ')} placeholder="168, 84, 48, 24, 12" required />
        </label>
        <label>
          Wild Cards join at stage
          <select name="wcStage" defaultValue={String(f.wcStage)}>
            <option value="0">No Wild Cards</option>
            {f.path.map((_, i) => (
              <option key={i} value={i + 1}>
                {c.plan[i + 1]?.name ?? `Stage ${i + 2}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Matches per group, each stage
          <input name="matches" defaultValue={c.plan.map((p) => p.matches).join(', ')} />
        </label>
        <label>
          Stage names (optional, comma separated)
          <input name="names" defaultValue={(f.names ?? []).join(', ')} placeholder="Stage 1, Stage 2, …, Grand Final" />
        </label>
        <label>
          Grand Final
          <select name="finalMode" defaultValue={f.finalMode}>
            <option value="normal">Most points wins</option>
            <option value="rush">Champion Rush (12-team final)</option>
          </select>
        </label>
        <label>
          Champion Rush points target
          <input name="rushTarget" type="number" min={1} defaultValue={f.rushTarget} />
        </label>
        <label>
          First match time (IST)
          <input name="firstTime" type="time" defaultValue={f.firstTime ?? '18:00'} />
        </label>
        <label>
          Minutes between matches
          <input name="gapMinutes" type="number" min={10} max={240} defaultValue={f.gapMinutes ?? 40} />
        </label>
      </div>
      <button className="btn" disabled={busy}>
        Save bracket
      </button>
    </form>
  );
}

/** Template numbers (old site tplEditor): stages are fixed; the admin edits Total and Qualified. Wild Cards are worked out. */
function TemplateForm({ c, busy, onSave }: { c: Competition; busy: boolean; onSave: (b: object) => void }) {
  const [counts, setCounts] = useState<Record<string, { total?: number; qualified?: number | null }>>(() =>
    Object.fromEntries(
      c.plan.map((p) => [
        p.key!,
        {
          total: p.entering,
          qualified: p.final || p.kind === 'cs' ? null : p.advancing,
        },
      ]),
    ),
  );
  const set = (k: string, f: 'total' | 'qualified', v: string) =>
    setCounts((x) => ({
      ...x,
      [k]: { ...x[k], [f]: v === '' ? undefined : Number(v) },
    }));
  const doneKeys = new Set(c.stages.filter((s) => s.status === 'done').map((s) => s.tpl));
  const madeKeys = new Set(c.stages.map((s) => s.tpl));
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ tplCounts: counts });
      }}
    >
      <h3>{c.format.templateLabel}: team numbers</h3>
      <p className="small muted">
        The stages are fixed by the template. Change Total and Qualified; Wild Cards are what is left (Total minus the qualifiers coming in). Pools of a paired
        stage play each other in lobbies of 12; ClashSquad pairs send their winner through.
      </p>
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Stage</th>
              <th>Lane</th>
              <th>Total</th>
              <th>Qualified</th>
              <th>Wild Cards</th>
            </tr>
          </thead>
          <tbody>
            {c.plan.map((p) => {
              const k = p.key!;
              const done = doneKeys.has(k);
              return (
                <tr key={k}>
                  <td>
                    <b>{p.name}</b>
                    <div className="small muted">
                      {p.kind === 'cs'
                        ? `ClashSquad · best of ${p.bestOf ?? 1}`
                        : p.kind === 'paired'
                          ? '3 groups, paired lobbies'
                          : `${p.matches} matches per group`}
                    </div>
                  </td>
                  <td className="small">{LANE[p.path ?? 'main']}</td>
                  <td>
                    <input
                      type="number"
                      min={2}
                      style={{ width: 80 }}
                      disabled={busy || madeKeys.has(k)}
                      value={counts[k]?.total ?? ''}
                      onChange={(e) => set(k, 'total', e.target.value)}
                    />
                  </td>
                  <td>
                    {p.final ? (
                      'Champion'
                    ) : p.kind === 'cs' ? (
                      <span className="small">{Math.floor((counts[k]?.total ?? 0) / 2)} winners</span>
                    ) : (
                      <input
                        type="number"
                        min={1}
                        style={{ width: 80 }}
                        disabled={busy || done}
                        value={counts[k]?.qualified ?? ''}
                        onChange={(e) => set(k, 'qualified', e.target.value)}
                      />
                    )}
                  </td>
                  <td>{p.entry === 'wc' ? `${p.entering} (Wild Card entry)` : p.entry === 'slots' ? 'Registered teams' : p.wcJoin || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button className="btn" disabled={busy}>
        Save numbers
      </button>
    </form>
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
          <span className={`badge ${st.status === 'done' ? 'b-ok' : st.status === 'published' ? 'b-live' : 'b-warn'}`}>
            {st.status === 'published' ? 'running' : st.status}
          </span>
        </h3>
        <span className="small muted">
          {st.kind === 'cs'
            ? `${st.groups.length} pair${st.groups.length === 1 ? '' : 's'} · best of ${st.bestOf ?? 1}`
            : st.kind === 'paired'
              ? `${st.groups.filter((g) => g.kind === 'pool').length} groups${st.status !== 'draft' ? ` · ${st.groups.filter((g) => g.kind === 'lobby').length} lobbies` : ''} · ${st.matchesPerGroup} matches per lobby`
              : `${st.groups.length} groups · ${st.matchesPerGroup} matches each`}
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
