'use client';
import * as E from '@justice/engine';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { uploadShot } from '@/lib/upload';
import type { Competition, CGroup, CMatch, CStage } from '@/lib/competition';
import type { AdminTeam } from '@/lib/types';

// Admin → Upload screenshots, in the current site's look (prototype/ocr.js). The browser sends the screenshots to
// OUR API only; the API checks the staff login, asks the OCR service and links names to the registrations.
// Pick the match first; Publish saves the checked table as that match's result (players linked by registered slot).

interface Brief {
  id: string;
  code: string;
  name: string;
}
interface Player {
  read: string;
  conf: number;
  kills: number | null;
  killsChecked: boolean;
  crop: string | null;
  killsCrop: string | null;
  link: { slot: number; ign: string; how: string } | null;
  suggestion: { slot: number; ign: string } | null;
  alsoIn: Brief[];
}
interface Rank {
  rank: number;
  shot: number;
  partial: boolean;
  team: Brief | null;
  sure: boolean;
  linked: number;
  second: (Brief & { linked: number }) | null;
  players: Player[];
}
interface Result {
  seconds: number | null;
  teams: Rank[];
  totals: { ranks: number; found: number; players: number };
}

const HOW_LABEL: Record<string, string> = { exact: 'Exact', lookalike: 'Look-alike', tag: 'Matched' };
const MAX = 10 * 1024 * 1024;

export function OcrUpload({ tournamentId }: { tournamentId: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [shots, setShots] = useState<(File | null)[]>([null, null]);
  const [urls, setUrls] = useState<(string | null)[]>([null, null]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [kills, setKills] = useState<Record<string, string>>({});
  const [ok, setOk] = useState<Record<string, boolean>>({});
  const [comp, setComp] = useState<Competition | null>(null);
  const [matchId, setMatchId] = useState('');
  const [teamFix, setTeamFix] = useState<Record<number, string>>({});
  const [pubMsg, setPubMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // The admin's own choices: which registered player a name is ('slot:N' or 'sub'), and rows taken out of the result.
  const [pickP, setPickP] = useState<Record<string, string>>({});
  const [dropped, setDropped] = useState<Record<number, boolean>>({});
  const [roster, setRoster] = useState<Record<string, Array<{ slot: number; ign: string }>>>({});

  useEffect(() => {
    api<Competition>(`/admin/tournaments/${tournamentId}/competition`).then(setComp, () => setComp(null));
    // Registered players of every team, for the "Registered player" choice in the table.
    api<AdminTeam[]>(`/admin/tournaments/${tournamentId}/teams`).then(
      (ts) => setRoster(Object.fromEntries(ts.map((t) => [t.id, t.members.map((m) => ({ slot: m.slot, ign: m.ign }))]))),
      () => setRoster({}),
    );
  }, [tournamentId]);
  const open: Array<{ st: CStage; g: CGroup; m: CMatch }> = (comp?.stages ?? [])
    .filter((st) => st.status === 'published')
    .flatMap((st) =>
      st.kind !== 'cs'
        ? st.groups.flatMap((g) => g.matches.filter((m) => m.resultStatus !== 'APPROVED' && m.resultStatus !== 'SKIPPED').map((m) => ({ st, g, m })))
        : [],
    );
  const target = open.find((x) => x.m.id === matchId) ?? null;

  useEffect(() => {
    api<{ enabled: boolean }>('/admin/ocr/status')
      .then((r) => setEnabled(r.enabled))
      .catch(() => setEnabled(false));
  }, []);
  // Free the preview pictures when they change or the page closes.
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);

  function pick(i: number, f: File | null) {
    setError(null);
    if (f && !/^image\/(png|jpeg|webp)$/.test(f.type)) return setError(`${f.name}: use a PNG, JPG or WebP screenshot.`);
    if (f && f.size > MAX) return setError(`${f.name}: screenshot must be under 10 MB.`);
    setShots((s) => s.map((x, j) => (j === i ? f : x)));
    setUrls((u) => u.map((x, j) => (j === i ? (f ? URL.createObjectURL(f) : null) : x)));
  }

  async function run() {
    const form = new FormData();
    shots.filter((f): f is File => !!f).forEach((f, i) => form.append(`shot${i + 1}`, f));
    setBusy(true);
    setError(null);
    setRes(null);
    setKills({});
    setOk({});
    setPickP({});
    setDropped({});
    try {
      setRes(await api<Result>(`/admin/tournaments/${tournamentId}/ocr/extract`, { method: 'POST', body: form }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const sorted = useMemo(() => [...(res?.teams ?? [])].sort((a, b) => a.rank - b.rank), [res]);
  const tally = useMemo(() => {
    const t = { ok: 0, check: 0, other: 0 };
    sorted.forEach((r) => r.players.forEach((p) => (p.link ? t.ok++ : p.alsoIn.length ? t.other++ : t.check++)));
    return t;
  }, [sorted]);

  const key = (r: Rank, j: number) => `${r.rank}:${j}`;
  const teamOfRank = (r: Rank) => teamFix[r.rank] || r.team?.id || '';

  async function publish() {
    if (!res || !target) return;
    setPubMsg(null);
    const problems: string[] = [];
    const used = new Set<string>();
    const results = sorted
      .filter((r) => !dropped[r.rank])
      .map((r) => {
        const teamId = teamOfRank(r);
        if (!teamId) problems.push(`#${r.rank}: choose the team`);
        else if (!target.g.teams.some((t) => t.id === teamId)) problems.push(`#${r.rank}: that team is not in ${target.g.name}`);
        if (used.has(teamId)) problems.push(`#${r.rank}: a team is used twice`);
        used.add(teamId);
        const slots = new Set<number>();
        const players = r.players.map((p, j) => {
          const chosen = pickP[key(r, j)] ?? '';
          const k = killsOf(r, j);
          if (k === null || !Number.isInteger(k) || k < 0) problems.push(`#${r.rank}: eliminations missing for ${p.read || 'a player'}`);
          if (p.alsoIn.length && !p.link) problems.push(`#${r.rank}: ${p.read} is registered for another team`);
          const slot = chosen.startsWith('slot:')
            ? Number(chosen.slice(5))
            : chosen === 'sub'
              ? undefined
              : (p.link?.slot ?? (ok[key(r, j)] ? p.suggestion?.slot : undefined));
          if (!p.link && !chosen && !ok[key(r, j)]) problems.push(`#${r.rank}: tick Verified for ${p.read || 'a player'}`);
          if (slot && slots.has(slot)) problems.push(`#${r.rank}: player ${slot} is used twice`);
          if (slot) slots.add(slot);
          return {
            slot,
            subName: slot ? undefined : p.read.slice(0, 40),
            kills: k ?? 0,
            ocrText: p.read.slice(0, 80),
            ocrConfidence: p.conf,
            verified: !!p.link || !!chosen || !!ok[key(r, j)],
          };
        });
        return { teamId, place: r.rank, players };
      });
    if (problems.length) return setPubMsg({ ok: false, text: [...new Set(problems)].slice(0, 6).join(' · ') });
    // Keep the screenshots with the match as proof. The results are published even if that fails.
    let kept = '';
    if (!target.m.shots?.length)
      for (const f of shots)
        if (f)
          await uploadShot(target.m.id, f).catch(() => {
            kept = ' The screenshots could not be saved with the match.';
          });
    try {
      await api(`/admin/matches/${target.m.id}/results`, { method: 'PUT', json: { results, approve: true, source: 'ocr' } });
      setPubMsg({ ok: true, text: `Published to ${target.st.name} · ${target.g.name} · Match ${target.m.no}. Teams not in the screenshots are no-shows.${kept}` });
      setComp(await api<Competition>(`/admin/tournaments/${tournamentId}/competition`));
      setMatchId('');
    } catch (e) {
      setPubMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Could not publish.' });
    }
  }
  const killsOf = (r: Rank, j: number) => {
    const v = kills[key(r, j)];
    if (v !== undefined) return v === '' ? null : Number(v);
    return r.players[j].kills;
  };

  return (
    <>
      <h1>Upload screenshots</h1>
      <p className="sub">
        Upload the Free Fire result screen of a match. The reader finds every team, player and elimination and links each name to the team&apos;s registration.
        You check the table.
      </p>
      {enabled === false ? (
        <div className="notice" style={{ marginBottom: 12 }}>
          <b>Screenshot reader not connected.</b> Set <code>OCR_URL</code> and <code>OCR_API_KEY</code> in the API&apos;s settings, and the same key on the OCR
          service.
        </div>
      ) : null}
      <div className="card">
        <label>
          Match
          <select value={matchId} onChange={(e) => setMatchId(e.target.value)}>
            <option value="">Choose the match these screenshots are from…</option>
            {open.map((x) => (
              <option key={x.m.id} value={x.m.id}>
                {x.st.name} · {x.g.name} · Match {x.m.no}
                {x.m.map ? ` · ${x.m.map}` : ''}
              </option>
            ))}
          </select>
        </label>
        {comp && !open.length ? <p className="small muted">No match is waiting for results. You can still read screenshots to check them.</p> : null}
        <div className="ocr-slots">
          {[0, 1].map((i) => (
            <label key={i} className={`ocr-slot${shots[i] ? ' has' : ''}`}>
              {urls[i] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urls[i]!} alt={`Screenshot ${i + 1} preview`} />
              ) : (
                <span className="ocr-ph">＋</span>
              )}
              <span className="ocr-cap">
                <b>Screenshot {i + 1}</b> {i ? '(optional) · scrolled to the bottom of the list' : '· top of the list'}
                {shots[i] ? ` · ${shots[i]!.name}` : ''}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(e) => {
                  pick(i, e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </label>
          ))}
        </div>
        <div className="row">
          <button type="button" className="btn" disabled={!shots.some(Boolean) || busy || enabled === false} onClick={run}>
            {busy ? 'Processing…' : res ? 'Read again' : 'Process results'}
          </button>
          {shots.some(Boolean) || res ? (
            <button
              type="button"
              className="btn ghost small"
              disabled={busy}
              onClick={() => {
                setShots([null, null]);
                setUrls([null, null]);
                setRes(null);
                setError(null);
              }}
            >
              Clear
            </button>
          ) : null}
          <span className={`small ${error ? 'bad' : 'muted'}`} role="status">
            {error ??
              (busy
                ? 'Reading screenshots… this takes about 20–40 seconds.'
                : res
                  ? `Read ${res.totals.ranks} teams${res.seconds ? ` in ${res.seconds}s` : ''}. Check the rows marked in yellow.`
                  : '')}
          </span>
        </div>
      </div>

      {res ? (
        <div className="card">
          <div className="row between">
            <h3>Match result: teams and players</h3>
            <span className="small muted">
              {res.totals.ranks} teams · {res.totals.found} found from players · {res.totals.players} player records
            </span>
          </div>
          <p className="small ocr-tally">
            Tournament list check: <span className="good">{tally.ok} match their team&apos;s registration</span> · {tally.check} to check
            {tally.other ? <span className="bad"> · {tally.other} registered for another team</span> : null}
          </p>
          <div className="tw">
            <table className="ocr-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Team</th>
                  <th>Name on screen</th>
                  <th>Registered player</th>
                  <th>Elims</th>
                  <th>Check</th>
                  <th>Team elims</th>
                  <th>Pos pts</th>
                  <th>Total</th>
                </tr>
              </thead>
              {sorted.map((r) => {
                const n = Math.max(r.players.length, 1);
                const k = r.players.reduce((a, _p, j) => a + (killsOf(r, j) ?? 0), 0);
                const pp = E.PLACEMENT_POINTS[r.rank - 1] ?? 0;
                const head = (
                  <>
                    <td className="ocr-tcell num" rowSpan={n}>
                      <b>#{r.rank}</b>
                    </td>
                    <td className="ocr-tcell" rowSpan={n}>
                      <b>{r.team ? r.team.name : 'Team not found'}</b>
                      {r.team ? <div className="small muted">{r.team.code}</div> : null}
                      {target ? (
                        <select
                          aria-label={`Team at rank ${r.rank}`}
                          value={teamOfRank(r)}
                          onChange={(e) => setTeamFix((f) => ({ ...f, [r.rank]: e.target.value }))}
                          style={{ maxWidth: 170 }}
                        >
                          <option value="">Choose team…</option>
                          {target.g.teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <div>
                        {!r.team ? (
                          <span className="badge b-bad">Not on the tournament list</span>
                        ) : r.sure ? (
                          <span className="badge b-ok" title="All players cross-checked with the registrations">
                            Found from players · {r.linked}/{r.players.length}
                          </span>
                        ) : (
                          <span className="badge b-warn">
                            Check team · {r.linked}/{r.players.length} players match
                            {r.second?.linked ? ` · ${r.second.name} also close` : ''}
                          </span>
                        )}
                      </div>
                      <div className="small muted">
                        {r.players.length}/4 players · screenshot {r.shot}
                        {r.partial ? ' · cut off' : ''}
                      </div>
                      <button
                        type="button"
                        className="btn ghost small"
                        title="Leave this row out of the result (for example a team from another group, or a row read twice)"
                        onClick={() => setDropped((d) => ({ ...d, [r.rank]: true }))}
                      >
                        Remove row
                      </button>
                    </td>
                  </>
                );
                const tail = (
                  <>
                    <td className="ocr-tcell num" rowSpan={n}>
                      <b>{k}</b>
                    </td>
                    <td className="ocr-tcell num" rowSpan={n}>
                      {pp}
                    </td>
                    <td className="ocr-tcell num" rowSpan={n}>
                      <b>{pp + k * E.POINTS_PER_KILL}</b>
                    </td>
                  </>
                );
                if (dropped[r.rank])
                  return (
                    <tbody key={r.rank} className="ocr-grp">
                      <tr>
                        <td className="ocr-tcell num">
                          <b>#{r.rank}</b>
                        </td>
                        <td colSpan={8} className="small muted">
                          Removed: {r.team ? r.team.name : 'team not found'} ({r.players.map((p) => p.read).join(', ')}) is left out of the result.{' '}
                          <button type="button" className="btn ghost small" onClick={() => setDropped((d) => ({ ...d, [r.rank]: false }))}>
                            Undo
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  );
                if (!r.players.length)
                  return (
                    <tbody key={r.rank} className="ocr-grp">
                      <tr>
                        {head}
                        <td colSpan={4} className="muted small">
                          No players read for this team.
                        </td>
                        {tail}
                      </tr>
                    </tbody>
                  );
                return (
                  <tbody key={r.rank} className="ocr-grp">
                    {r.players.map((p, j) => {
                      const conf = Math.round((p.conf || 0) * 100);
                      const sure = !!p.link && !p.killsChecked && Number.isInteger(p.kills);
                      const verified = ok[key(r, j)] || !!pickP[key(r, j)];
                      return (
                        <tr key={j} className={p.alsoIn.length && !p.link ? 'dup' : !sure && !verified ? 'warn' : ''}>
                          {j ? null : head}
                          <td>
                            {p.crop ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className="ocr-crop" src={p.crop} alt="Name as shown on the screenshot" />
                            ) : null}
                            <span className="ocr-read">{p.read || '—'}</span>
                            <div>
                              <span className={`badge ${conf >= 85 ? 'b-ok' : conf >= 60 ? 'b-warn' : 'b-bad'}`}>{conf}%</span>
                              {p.link ? (
                                <span className="badge b-ok" title="Linked automatically to the team's registered player">
                                  {' '}
                                  {HOW_LABEL[p.link.how] ?? 'Exact'}
                                </span>
                              ) : p.suggestion ? (
                                <span className="badge b-warn"> Suggested</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="ocr-reg small">
                            {p.link ? (
                              <span className="good" title="Registered In Game Name, exactly as entered">
                                {p.link.ign} <span className="muted">· player {p.link.slot}</span>
                              </span>
                            ) : p.suggestion ? (
                              <span>
                                Maybe <b>{p.suggestion.ign}</b> (player {p.suggestion.slot}): check
                              </span>
                            ) : (
                              <span className="muted">Not on this team&apos;s list</span>
                            )}
                            {p.alsoIn.length ? <div className="bad">Registered for {p.alsoIn.map((x) => x.name).join(', ')}</div> : null}
                            {roster[teamOfRank(r)] ? (
                              <div>
                                <select
                                  aria-label={`Registered player for ${p.read || 'this name'}`}
                                  value={pickP[key(r, j)] ?? ''}
                                  onChange={(e) => setPickP((s) => ({ ...s, [key(r, j)]: e.target.value }))}
                                  style={{ maxWidth: 190 }}
                                >
                                  <option value="">{p.link ? 'Keep this link' : 'Choose the player…'}</option>
                                  {roster[teamOfRank(r)].map((m) => (
                                    <option key={m.slot} value={`slot:${m.slot}`}>
                                      {m.slot}. {m.ign}
                                    </option>
                                  ))}
                                  <option value="sub">Substitute (keep the name as read)</option>
                                </select>
                              </div>
                            ) : null}
                          </td>
                          <td>
                            {p.killsCrop ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className="ocr-crop k" src={p.killsCrop} alt="Eliminations as shown" />
                            ) : null}
                            <input
                              className="ocr-k"
                              type="number"
                              min={0}
                              max={99}
                              aria-label="Eliminations"
                              value={killsOf(r, j) ?? ''}
                              onChange={(e) => setKills((s) => ({ ...s, [key(r, j)]: e.target.value }))}
                            />
                            {p.killsChecked ? (
                              <>
                                <br />
                                <span className="badge b-warn">Re-read</span>
                              </>
                            ) : null}
                          </td>
                          <td>
                            {sure ? (
                              <span className="badge b-ok">OK</span>
                            ) : (
                              <label className="inl chk">
                                <input type="checkbox" checked={!!verified} onChange={(e) => setOk((s) => ({ ...s, [key(r, j)]: e.target.checked }))} />{' '}
                                Verified
                              </label>
                            )}
                          </td>
                          {j ? null : tail}
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
          {pubMsg ? (
            <div className={pubMsg.ok ? 'notice' : 'errors'} style={{ marginTop: 12 }}>
              {pubMsg.text}
            </div>
          ) : null}
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn green" disabled={!target || busy} onClick={publish}>
              Publish result
            </button>
            <span className="small muted">
              {target ? `To ${target.st.name} · ${target.g.name} · Match ${target.m.no}. Standings update at once.` : 'Choose the match at the top first.'}
            </span>
          </div>
        </div>
      ) : null}
    </>
  );
}
