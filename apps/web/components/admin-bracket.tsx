'use client';
import { useState } from 'react';
import * as E from '@justice/engine';
import { PRESETS, TEMPLATES, type Competition, type CPlanRow } from '@/lib/competition';

/**
 * Bracket editor (demo Settings → Format: pathEditor, wcBlock and tplEditor), used in Settings and Stages & groups.
 * Every group has 12 teams, so the admin only sets how many teams play each stage; groups and qualifiers follow from that.
 */
const G = E.GROUP_SIZE;
const MAX_STAGES = 21;
type Counts = Record<string, { total?: number; qualified?: number | null }>;
interface Draft {
  format: string; // preset key, 'custom' or 'tpl:<key>'
  slots: number;
  wc: number; // 0 = no Wild Cards
  wcLast: number;
  path: number[];
  wcStage: number;
  matches: number[];
  names: string[];
  finalMode: 'normal' | 'rush';
  rushTarget: number;
  firstTime: string;
  gapMinutes: number;
  counts: Counts;
}
// Ready-made formats (demo FORMATS).
const FORMATS: Record<string, { s1: number; later: number; m: number; fm: number; mode: 'normal' | 'rush' }> = {
  standard: { s1: 8, later: 6, m: 6, fm: 12, mode: 'normal' },
  quick: { s1: 6, later: 4, m: 4, fm: 8, mode: 'normal' },
  long: { s1: 9, later: 8, m: 8, fm: 12, mode: 'normal' },
  rush: { s1: 8, later: 6, m: 6, fm: 12, mode: 'rush' },
};

// Keep each stage's matches and name when stages are added or removed: the final keeps its own.
const remapMatches = (m: number[], len: number) => {
  const fin = m[m.length - 1] ?? E.FINAL_MATCHES;
  const out: number[] = [];
  for (let i = 0; i < len - 1; i++) out.push(i < m.length - 1 ? m[i] : (out[i - 1] ?? m[0] ?? E.MATCHES));
  return [...out, fin];
};
const remapNames = (n: string[], len: number) => [...Array.from({ length: len - 1 }, (_, i) => (i < n.length - 1 ? n[i] : '')), n[n.length - 1] ?? ''];
const fixWc = (wc: number, path: number[], ws: number, slots: number): number => (!wc ? 0 : ws >= 1 && ws <= path.length ? ws : E.defaultWcStage(path, wc, slots));

/** After one count changes: keep the counts before it and the final, and spread the rest so the number of stages stays the same. */
function tidy(slots: number, wc: number, path: number[], ws: number, from: number) {
  const last = path.length - 1;
  const fin = path[last];
  if (from >= last) return { path, wcStage: fixWc(wc, path, ws, slots) };
  const keep = path.slice(0, Math.max(0, from + 1));
  for (let j = keep.length; j < last; j++) {
    const prev = keep.length ? keep[keep.length - 1] : slots;
    if (path[j] % G || path[j] < G || path[j] >= prev || path[j] <= fin) break;
    keep.push(path[j]);
  }
  const out: number[] = keep.length === last ? [...keep, fin] : (E.spreadPath(slots, path.length + 1, fin, keep) ?? [...keep, ...path.slice(keep.length)]);
  return { path: out, wcStage: fixWc(wc, out, ws, slots) };
}

const qual = (topN: number | null, extra: number) => `Top ${topN ?? 0}${extra ? ` + ${extra} best next` : ''}`;
const groupsOf = (n: number) =>
  n >= G && n % G === 0 ? `${n / G} group${n > G ? 's' : ''}` : <span style={{ color: 'var(--ff-red)' }}>not a multiple of 12</span>;

/** A number box that hands over its value when the admin leaves it, so half-typed numbers never re-work the bracket. */
function Num({
  value,
  onSet,
  label,
  ...rest
}: { value: number | ''; onSet: (n: number) => void; label: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const done = (el: HTMLInputElement) => {
    const n = Math.floor(Number(el.value));
    if (el.value !== '' && Number.isFinite(n) && n !== value) onSet(n);
    else if (el.value === '') el.value = String(value);
  };
  return (
    <input
      key={String(value)}
      type="number"
      defaultValue={value}
      aria-label={label}
      onBlur={(e) => done(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      {...rest}
    />
  );
}

function start(c: Competition, slots: number, wildCards: number): Draft {
  const n = c.format.path.length + 1;
  const tpl = c.format.template;
  // A template's own numbers are not a normal bracket: suggest one for when the admin switches back.
  const base = tpl ? (E.suggestPath(E.slotsOk(slots) ? slots : 24, 0, 8, 6) as { path: number[]; wcStage: number }) : null;
  return {
    format: tpl ? `tpl:${tpl}` : 'custom',
    slots: tpl && !E.slotsOk(slots) ? 24 : slots,
    wc: tpl ? 0 : wildCards,
    wcLast: wildCards || G,
    path: base ? base.path : c.format.path,
    wcStage: base ? 0 : fixWc(wildCards, c.format.path, c.format.wcStage, slots),
    matches: base ? remapMatches([E.MATCHES, E.FINAL_MATCHES], base.path.length + 1) : c.plan.map((p) => p.matches),
    names: base ? remapNames([], base.path.length + 1) : c.stages.length ? Array.from({ length: n }, (_, i) => c.stages[i]?.name ?? c.format.names?.[i] ?? '') : remapNames(c.format.names ?? [], n),
    finalMode: tpl ? 'normal' : c.format.finalMode,
    rushTarget: c.format.rushTarget || 80,
    firstTime: c.format.firstTime ?? '18:00',
    gapMinutes: c.format.gapMinutes ?? 40,
    counts: tpl ? Object.fromEntries(c.plan.map((p) => [p.key!, { total: p.entering, qualified: p.final || p.kind === 'cs' ? null : p.advancing }])) : {},
  };
}

export function BracketEditor({
  c,
  slots,
  wildCards,
  busy,
  onSave,
}: {
  c: Competition;
  slots: number;
  wildCards: number;
  busy: boolean;
  onSave: (body: object, done: string) => void;
}) {
  const [d, setD] = useState<Draft>(() => start(c, slots, wildCards));
  const [note, setNote] = useState<string | null>(null);
  const set = (x: Partial<Draft>) => {
    setNote(null);
    setD((o) => {
      const next = { ...o, ...x };
      const n = next.path.length + 1;
      return { ...next, matches: next.matches.length === n ? next.matches : remapMatches(next.matches, n), names: next.names.length === n ? next.names : remapNames(next.names, n) };
    });
  };

  const made = c.stages.length;
  const tplKey = d.format.startsWith('tpl:') ? d.format.slice(4) : null;
  // Counts that cannot change any more: that stage exists, or the stage before it has finished.
  let locked = 0;
  while (c.stages[locked + 1] || c.stages[locked]?.status === 'done') locked++;
  const wcLock = c.stages.some((s) => s.wildCardsJoining > 0);
  const n = d.path.length;
  const name = (i: number): string => d.names[i] || E.defaultStageName(i, n + 1);

  function chooseFormat(v: string) {
    if (v.startsWith('tpl:')) return set({ format: v, counts: v.slice(4) === c.format.template ? start(c, slots, wildCards).counts : {} });
    const f = FORMATS[v];
    if (!f) return set({ format: 'custom' });
    const keep = d.path.slice(0, locked);
    const b = E.suggestPath(d.slots, d.wc, f.s1, f.later, keep.length ? { path: keep, wcStage: d.wcStage } : undefined) as { path: number[]; wcStage: number };
    const len = b.path.length + 1;
    set({
      format: v,
      path: b.path,
      wcStage: d.wc ? b.wcStage : 0,
      finalMode: f.mode,
      matches: Array.from({ length: len }, (_, i) => (i < made ? d.matches[i] : i === len - 1 ? f.fm : f.m)),
    });
  }
  const custom = (x: Partial<Draft>) => set({ format: 'custom', ...x });
  function stageCount(want: number) {
    const fin = d.path[n - 1];
    const keep = d.path.slice(0, locked);
    const out = want >= 2 && want <= MAX_STAGES ? (E.spreadPath(d.slots, want, fin, keep) as number[] | null) : null;
    if (!out) {
      setD((o) => ({ ...o, path: [...o.path] }));
      return setNote(`${want} stages do not fit between ${keep.length ? keep[keep.length - 1] : d.slots} teams and a ${fin}-team Grand Final. Try another number, or change the size of the final.`);
    }
    custom({ path: out, wcStage: fixWc(d.wc, out, d.wcStage, d.slots) });
  }
  function removeStage(k: number) {
    const path = d.path.filter((_, i) => i !== k);
    const t = tidy(d.slots, d.wc, path, d.wcStage > k + 1 ? d.wcStage - 1 : d.wcStage, k - 1);
    custom({ ...t, matches: d.matches.filter((_, i) => i !== k + 1), names: d.names.filter((_, i) => i !== k + 1) });
  }
  const setWc = (wc: number) => custom({ wc, wcLast: wc || d.wcLast, ...tidy(d.slots, wc, d.path, d.wcStage, locked - 1) });

  const plan = E.planPath(d.slots, d.wc, d.path, d.wcStage, { matchesList: d.matches, names: d.names }) as CPlanRow[];
  const problems = tplKey
    ? (E.checkTemplate(
        E.TEMPLATES[tplKey],
        d.counts,
        new Set(c.stages.map((s) => s.tpl)),
        new Set(c.stages.filter((s) => s.status === 'done').map((s) => s.tpl)),
      ) as string[])
    : [
        ...(E.checkPath(d.slots, d.wc, d.path, d.wcStage, made, d.names) as string[]),
        ...(d.finalMode === 'rush' && d.path[n - 1] > G ? ['Champion Rush needs a 12-team Grand Final (one room)'] : []),
      ];

  function save() {
    if (tplKey) return onSave({ template: tplKey, tplCounts: d.counts, firstTime: d.firstTime, gapMinutes: d.gapMinutes }, 'Template saved. Slots and Wild Card places follow it.');
    onSave(
      {
        template: null,
        capacity: d.slots,
        wildcardSlots: d.wc,
        path: d.path,
        wcStage: d.wcStage,
        matches: d.matches,
        names: d.names.map((x) => E.cleanStageName(x) as string),
        finalMode: d.finalMode,
        rushTarget: d.rushTarget,
        firstTime: d.firstTime,
        gapMinutes: d.gapMinutes,
      },
      'Bracket saved.',
    );
  }

  const nameBox = (i: number) => (
    <input
      value={d.names[i] ?? ''}
      maxLength={24}
      placeholder={E.defaultStageName(i, n + 1)}
      aria-label={`Name of stage ${i + 1}`}
      disabled={i < made}
      title={i < made ? 'Locked: this stage already exists' : 'Stage name (letters, numbers, spaces)'}
      onChange={(e) => set({ names: d.names.map((x, j) => (j === i ? e.target.value : x)) })}
    />
  );
  const matchBox = (i: number) => (
    <Num
      value={d.matches[i]}
      min={1}
      max={30}
      label={`${name(i)}: matches per group`}
      disabled={i < made}
      title={i < made ? 'Locked: this stage already exists' : undefined}
      onSet={(v) => set({ matches: d.matches.map((x, j) => (j === i ? Math.min(30, Math.max(1, v)) : x)) })}
    />
  );
  const why = (k: number) => {
    const st = c.stages[k + 1];
    return !st ? 'the stage before has finished' : st.status === 'draft' ? 'teams already placed' : st.status === 'done' ? 'already played' : 'this stage has started';
  };

  return (
    <div className="card">
      <h3>Format</h3>
      <label>
        Bracket format
        <select value={d.format} disabled={busy || made > 0} onChange={(e) => chooseFormat(e.target.value)}>
          {PRESETS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label} ({p.note})
            </option>
          ))}
          <option value="custom">Custom (your own team counts)</option>
          <optgroup label="Roadmap templates (fixed stages)">
            {TEMPLATES.map((t) => (
              <option key={t.key} value={`tpl:${t.key}`}>
                {t.label}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {made ? <p className="small muted">The format can only change before the first stage is generated. Later stages can still be edited below.</p> : null}

      {tplKey ? (
        <TemplateRows tplKey={tplKey} c={c} counts={d.counts} onChange={(counts) => set({ counts })} />
      ) : (
        <>
          <p className="small muted" style={{ margin: '4px 0 0' }}>
            Every group has exactly <b style={{ color: 'var(--ink)' }}>12 teams</b>. Choose how many stages you want and how many teams play each one (multiples of
            12). Stage 1 is the number of slots teams register for. The groups and who qualifies follow from the counts.
          </p>
          <div className="pf" style={{ marginTop: 10 }}>
            <div>
              <label>Number of stages (incl. Grand Final)</label>
              <Num value={n + 1} min={2} max={MAX_STAGES} label="Number of stages" disabled={locked >= n} onSet={stageCount} />
            </div>
            <div>
              <label>Teams per group</label>
              <input value="12 (fixed)" disabled title="Every group always has exactly 12 teams" readOnly />
            </div>
          </div>
          <div className="path">
            <div className="path-row path-head">
              <em>Stage name</em>
              <em>Teams</em>
              <em title="Matches each group plays in this stage">Matches</em>
              <em />
            </div>
            <div className="path-row">
              <div className="sn">{nameBox(0)}</div>
              <div>
                <Num
                  value={d.slots}
                  min={24}
                  max={4992}
                  step={G}
                  label="Stage 1 teams (total slots)"
                  disabled={made > 0}
                  onSet={(v) => custom({ slots: v, ...tidy(v, d.wc, d.path, d.wcStage, locked - 1) })}
                />
              </div>
              <div>{matchBox(0)}</div>
              <i />
              <span className="small muted">
                {made ? <b style={{ color: 'var(--ink)' }}>Locked: Stage 1 exists. </b> : null}
                {groupsOf(d.slots)} · this is the total slots teams register for
              </span>
            </div>
            {d.path.map((count, k) => {
              const i = k + 1;
              const prev = plan[k];
              const final = k === n - 1;
              const lock = k < locked;
              const joining = d.wc && d.wcStage === i ? d.wc : 0;
              return (
                <div key={k} className={`path-row${final ? ' final' : ''}`}>
                  <div className="sn">{nameBox(i)}</div>
                  <div>
                    <Num
                      value={count}
                      min={12}
                      step={G}
                      label={`${name(i)} teams`}
                      disabled={lock}
                      title={lock ? `Locked: ${why(k)}` : undefined}
                      onSet={(v) =>
                        custom(
                          tidy(
                            d.slots,
                            d.wc,
                            d.path.map((x, j) => (j === k ? v : x)),
                            d.wcStage,
                            k,
                          ),
                        )
                      }
                    />
                  </div>
                  <div>{matchBox(i)}</div>
                  {!final && !lock ? (
                    <button type="button" className="btn ghost small" title="Remove this stage" aria-label={`Remove ${name(i)}`} onClick={() => removeStage(k)}>
                      ✕
                    </button>
                  ) : (
                    <i />
                  )}
                  <span className="small muted">
                    {lock ? <b style={{ color: 'var(--ink)' }}>Locked: {why(k)}. </b> : null}
                    {groupsOf(count)}
                    {final ? ` · the champion is decided here${count > G ? ' (best total points across the groups)' : ''}` : ''}
                    {prev?.advancing && prev.advancing > 0 && count % G === 0
                      ? ` · ${prev.advancing} from ${name(k)} (${qual(prev.topN, prev.extra)} of ${prev.sizes.length} group${prev.sizes.length > 1 ? 's' : ''})${joining ? ` + ${joining} Wild Cards` : ''}`
                      : ''}
                  </span>
                </div>
              );
            })}
          </div>
          {locked < n ? (
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="btn ghost small" onClick={() => stageCount(n + 2)}>
                + Add a stage before the Grand Final
              </button>
            </div>
          ) : null}
          <div className="wc-opt">
            <label className="check" style={{ color: 'var(--ink)' }}>
              <input type="checkbox" checked={!!d.wc} disabled={wcLock} onChange={(e) => setWc(e.target.checked ? d.wcLast : 0)} /> Wild Card teams in this
              tournament
            </label>
            {d.wc ? (
              <>
                <div className="pf">
                  <div>
                    <label>How many Wild Card teams (multiple of 12)</label>
                    <Num value={d.wc} min={12} step={G} max={500} label="How many Wild Card teams" disabled={wcLock} onSet={(v) => setWc(Math.max(1, v))} />
                  </div>
                  <div>
                    <label>They join at</label>
                    <select
                      value={d.wcStage}
                      disabled={wcLock}
                      aria-label="Stage the Wild Cards join"
                      onChange={(e) => custom({ wcStage: Number(e.target.value) })}
                    >
                      {d.path.map((_, k) => (
                        <option key={k} value={k + 1} disabled={k + 1 < made}>
                          {name(k + 1)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="small muted" style={{ margin: '4px 0 0' }}>
                  {wcLock ? (
                    'Locked: the Wild Cards have already joined.'
                  ) : d.wc % G ? (
                    <span style={{ color: 'var(--ff-red)' }}>{d.wc} is not a multiple of 12. Use 12, 24, 36 …</span>
                  ) : (
                    `${d.wc} Wild Card teams = ${d.wc / G} group${d.wc > G ? 's' : ''} worth of places in the stage they join. Invite them on the Wild Cards page.`
                  )}
                </p>
              </>
            ) : (
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                No Wild Cards: only the registered teams play. Tick the box to invite teams straight into a later stage.
              </p>
            )}
          </div>
          <div className="pf">
            <div>
              <label>Grand Final mode</label>
              <select value={d.finalMode} aria-label="Grand Final mode" onChange={(e) => set({ finalMode: e.target.value as 'normal' | 'rush' })}>
                <option value="normal">Normal: most points wins</option>
                <option value="rush">Champion Rush</option>
              </select>
            </div>
            <div>
              <label>Champion Rush points target</label>
              <Num value={d.rushTarget} min={1} max={999} label="Champion Rush points target" onSet={(v) => set({ rushTarget: Math.min(999, Math.max(1, v)) })} />
            </div>
          </div>
        </>
      )}
      <div className="pf">
        <div>
          <label>First match time (IST)</label>
          <input type="time" value={d.firstTime} aria-label="First match time" onChange={(e) => e.target.value && set({ firstTime: e.target.value })} />
        </div>
        <div>
          <label>Minutes between matches</label>
          <Num value={d.gapMinutes} min={10} max={240} label="Minutes between matches" onSet={(v) => set({ gapMinutes: Math.min(240, Math.max(10, v)) })} />
        </div>
      </div>
      <p className="small muted">These apply to stages generated from now on. Groups of a draft stage can be changed on Stages &amp; groups.</p>
      {note ? <div className="notice">{note}</div> : null}
      {problems.length ? (
        <div className="notice" style={{ borderColor: 'var(--ff-red)', marginTop: 8 }}>
          <b>Fix before saving:</b> {problems[0]}.
        </div>
      ) : null}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn" disabled={busy || !!problems.length} onClick={save}>
          {busy ? 'Saving…' : 'Save bracket'}
        </button>
      </div>
    </div>
  );
}

const LANE_TITLE: Record<string, string> = { underdog: 'Underdog path', wc: 'Wild Card path', main: 'Main stages' };

/** A template's stages are fixed; the admin sets Total and Qualified. Wild Cards = Total minus the teams qualifying in. */
function TemplateRows({ tplKey, c, counts, onChange }: { tplKey: string; c: Competition; counts: Counts; onChange: (x: Counts) => void }) {
  const tpl = E.TEMPLATES[tplKey] as { label: string; stages: Array<{ key: string; name: string }> };
  const rows = E.tplPlan(tpl, counts) as Array<CPlanRow & { shapeError?: string | null; labels?: string[] | null }>;
  const nameOf = (k: string) => tpl.stages.find((x) => x.key === k)?.name ?? k;
  const set = (k: string, f: 'total' | 'qualified', v: number) =>
    // Send every row's number, so the saved template is exactly what is on screen.
    onChange({
      ...Object.fromEntries(rows.map((r) => [r.key!, { total: r.entering, qualified: r.final || r.kind === 'cs' ? null : r.advancing }])),
      [k]: { ...{ total: rows.find((r) => r.key === k)!.entering, qualified: rows.find((r) => r.key === k)!.advancing }, [f]: v },
    });
  const shape = (r: (typeof rows)[number]) => {
    const l = r.labels ?? ['1', '2', '3'];
    return r.kind === 'cs'
      ? `${r.units} ClashSquad pair${r.units! > 1 ? 's' : ''} · best of ${r.bestOf}`
      : r.kind === 'paired'
        ? `${r.units} groups of ${r.unitSize} (${l.join(', ')}) · groups play each other in lobbies of 12`
        : r.units === 1
          ? `1 lobby of ${r.entering}`
          : `${r.units} groups of 12`;
  };
  const lanes = [...new Set(rows.map((r) => r.path ?? 'main'))];
  const last = rows[rows.length - 1];
  return (
    <>
      <p className="small muted" style={{ margin: '8px 0 0' }}>
        <b style={{ color: 'var(--ink)' }}>{tpl.label}</b>: the stages are fixed. Change only each stage&apos;s <b style={{ color: 'var(--ink)' }}>Total</b> and{' '}
        <b style={{ color: 'var(--ink)' }}>Qualified</b> teams. The Wild Cards column fills itself: a stage&apos;s Total minus the teams qualifying into it.
      </p>
      <div className="path tpl-ed">
        <div className="path-row path-head">
          <em>Stage</em>
          <em>Total</em>
          <em>Qualified</em>
          <em title="Worked out: Total minus the teams qualifying in">Wild Cards</em>
        </div>
        {lanes.map((lane) => (
          <div key={lane} style={{ display: 'contents' }}>
            {lanes.length > 1 ? <div className="tpl-lane">{LANE_TITLE[lane]}</div> : null}
            {rows
              .filter((r) => (r.path ?? 'main') === lane)
              .map((r) => {
                const st = c.stages.find((s) => s.tpl === r.key);
                return (
                  <div key={r.key} className={`path-row${r.final ? ' final' : ''}`}>
                    <div className="sn">
                      <input value={r.name} disabled readOnly aria-label="Stage name (fixed)" />
                    </div>
                    <div>
                      <Num value={r.entering} min={2} label={`${r.name} total teams`} disabled={!!st} onSet={(v) => set(r.key!, 'total', v)} />
                    </div>
                    <div>
                      <Num
                        value={r.final ? '' : (r.advancing ?? '')}
                        min={1}
                        label={`${r.name} qualified teams`}
                        placeholder="–"
                        disabled={r.final || r.kind === 'cs' || st?.status === 'done'}
                        onSet={(v) => set(r.key!, 'qualified', v)}
                      />
                    </div>
                    <div>
                      <input
                        className={`tpl-wc${r.wcJoin > 0 ? ' on' : ''}`}
                        value={r.entry === 'slots' ? '–' : r.wcJoin}
                        disabled
                        readOnly
                        aria-label={`${r.name} Wild Cards joining`}
                      />
                    </div>
                    <span className="small muted">
                      {st ? <b style={{ color: 'var(--ink)' }}>Locked: generated. </b> : null}
                      {r.shapeError ? (
                        <span style={{ color: 'var(--ff-red)' }}>{r.shapeError}</span>
                      ) : (
                        `${shape(r)} · ${
                          r.final
                            ? `the champion is decided here${r.mode === 'rush' ? ` · Champion Rush ${r.rushTarget} pts` : ''}`
                            : r.kind === 'cs'
                              ? `${r.advancing} pair winners go through`
                              : `${qual(r.topN, r.extra)} of ${r.units} group${r.units! > 1 ? 's' : ''}, ${r.advancing} go through`
                        } · ${
                          r.entry === 'slots'
                            ? 'registered teams (total slots)'
                            : r.entry === 'wc'
                              ? `${r.entering} Wild Card teams`
                              : `${r.wcJoin > 0 ? `${r.wcJoin} Wild Cards join, ` : ''}${r.inQ} from ${(r.from ?? []).map(nameOf).join(' + ')}`
                        }`
                      )}
                    </span>
                  </div>
                );
              })}
          </div>
        ))}
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>
        Registered slots: <b style={{ color: 'var(--ink)' }}>{rows.find((r) => r.entry === 'slots')?.entering}</b> · Wild Card places:{' '}
        <b style={{ color: 'var(--ink)' }}>{rows.reduce((a, r) => a + (r.wcJoin || 0), 0)}</b>
        {last.mode === 'rush' ? ` · Grand Final: Champion Rush ${last.rushTarget} pts` : ''}
      </p>
    </>
  );
}
