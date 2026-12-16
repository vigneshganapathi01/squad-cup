'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CGroup, CMatch, Competition, CStage, PLACEMENT_POINTS, RESULT_LABEL, StandingRow, statusText, TeamRef, when } from '@/lib/competition';
import { Avatar } from '@/lib/look';

/** Public competition data (stages, groups, matches, standings); refreshed every 30 s while the page is open. */
export function useCompetition(slug: string | undefined) {
  const [c, setC] = useState<Competition | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!slug) return;
    let live = true;
    const load = () =>
      api<Competition>(`/tournaments/${slug}/competition`)
        .then((d) => live && setC(d))
        .catch((e) => live && setErr(e instanceof Error ? e.message : 'Could not load.'));
    void load();
    const id = setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [slug]);
  return { c, err };
}

/** The stage shown: ?stage=N, else the running stage, else the last finished one. */
export function pickStage(c: Competition, wanted: string | null): CStage | null {
  if (!c.stages.length) return null;
  const n = wanted === null ? NaN : Number(wanted);
  if (Number.isInteger(n) && c.stages[n]) return c.stages[n];
  return c.stages.find((s) => s.status === 'published') ?? c.stages[c.stages.length - 1];
}

export function StagePicker({ c, st, base }: { c: Competition; st: CStage; base: string }) {
  if (c.stages.length < 2) return null;
  return (
    <div className="seg" style={{ marginBottom: 12 }}>
      {c.stages.map((s, i) => (
        <Link key={s.id} href={`${base}?stage=${i}`} className={s.id === st.id ? 'on' : ''}>
          {s.name}
        </Link>
      ))}
    </div>
  );
}

export const NotYet = ({ what }: { what: string }) => <p className="muted">{what} appear here when the organiser publishes Stage 1.</p>;

/** Group name for matches: a paired stage's room is 'Lobby A vs B'. */
export const roomName = (g: CGroup) => (g.kind === 'lobby' ? `Lobby ${g.name}` : g.name);

export function GroupCards({ st }: { st: CStage }) {
  const lobbies = st.groups.filter((g) => g.kind === 'lobby');
  return (
    <>
      {st.kind === 'paired' ? (
        <p className="small muted">
          Groups play each other in lobbies of 12{lobbies.length ? `: ${lobbies.map((g) => g.name).join(', ')}` : ''}. Points count for each team&apos;s own
          group.
        </p>
      ) : null}
      {st.kind === 'cs' ? <p className="small muted">ClashSquad: each pair plays best of {st.bestOf ?? 1}; the winner goes through.</p> : null}
      <div className="grid g4">
        {st.groups
          .filter((g) => g.kind !== 'lobby')
          .map((g) => (
            <div key={g.id} className="groupcard">
              <h3>
                {g.name} <span className="muted small">{g.teams.length} teams</span>
              </h3>
              <ol>
                {g.teams.map((t) => (
                  <li key={t.id}>
                    {t.name}
                    {t.wildCard ? (
                      <span className="badge b-wc" style={{ marginLeft: 4 }}>
                        WC
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          ))}
      </div>
    </>
  );
}

type Row = { st: CStage; g: CGroup; m: CMatch };
export function MatchList({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div className="grid g3">
      {rows.map(({ st, g, m }) => (
        <div key={m.id} className={`mcard ${m.status === 'LIVE' ? 'live' : ''}`}>
          <div className="row between">
            <b>
              {roomName(g)} · {st.kind === 'cs' ? 'Game' : 'Match'} {m.no}
            </b>
            <span className={`badge ${m.status === 'LIVE' ? 'b-live' : m.resultStatus === 'APPROVED' ? 'b-ok' : 'b-warn'}`}>
              {m.resultStatus === 'APPROVED' ? 'Result' : m.resultStatus === 'SUBMITTED' ? 'Being checked' : statusText(m)}
            </span>
          </div>
          <p className="small muted" style={{ margin: '4px 0' }}>
            {st.name} · {st.kind === 'cs' ? 'ClashSquad' : (m.map ?? 'Map TBA')} · {when(m.scheduledAt)}
          </p>
          {m.cancelReason ? (
            <p className="small" style={{ margin: 0 }}>
              Reason: {m.cancelReason}. If it gets a new time, it will be shown here.
            </p>
          ) : null}
          {m.resultStatus === 'APPROVED' && st.kind === 'cs' ? (
            <p className="small" style={{ margin: 0 }}>
              🏆 Won by <b>{m.results.find((r) => r.rounds === 4)?.team.name ?? '—'}</b> ({m.results.map((r) => r.rounds ?? 0).join('–')})
            </p>
          ) : m.resultStatus === 'APPROVED' ? (
            <p className="small" style={{ margin: 0 }}>
              🏆 Booyah: <b>{m.results.find((r) => r.place === 1)?.team.name ?? '—'}</b> · <Link href={`/match?id=${m.id}`}>Check result →</Link>
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

// ---------- standings (same markup and rules as the demo site's leaderboard) ----------

/** UI only: a team's animation theme from a word in its name, shown as a tag and a row effect on the leaderboards. */
const TEAM_FX: Record<string, { tag: string; words: string[]; icon: string }> = {
  ember: {
    tag: 'Fire',
    words: ['fire', 'blaze', 'inferno', 'flame', 'burn', 'phoenix', 'fury', 'dragon', 'lava', 'heat', 'hell', 'rage', 'magma', 'ember'],
    icon: 'M12 2s5 4.5 5 10a5 5 0 0 1-10 0c0-3 2-4.5 2-4.5s0 2.5 2 3.5c0-4 1-9 1-9z',
  },
  storm: {
    tag: 'Storm',
    words: ['thunder', 'storm', 'bolt', 'lightning', 'volt', 'shock', 'flash', 'strike', 'spark', 'nova', 'tempest', 'cyclone'],
    icon: 'M13 2 4 14h7l-1 8 9-12h-7z',
  },
  frost: {
    tag: 'Frost',
    words: ['ice', 'frost', 'snow', 'winter', 'freeze', 'frozen', 'cold', 'blizzard', 'glacier', 'arctic', 'polar'],
    icon: 'M12 2v20M4.9 6.5l14.2 11M19.1 6.5 4.9 17.5M9 4l3 2 3-2M9 20l3-2 3 2',
  },
  venom: {
    tag: 'Venom',
    words: ['venom', 'viper', 'cobra', 'snake', 'toxic', 'poison', 'python', 'scorpion', 'acid', 'mamba'],
    icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  },
  void: {
    tag: 'Shadow',
    words: ['shadow', 'ghost', 'dark', 'night', 'phantom', 'void', 'reaper', 'soul', 'demon', 'ninja', 'rogue', 'death', 'specter', 'owl', 'owls'],
    icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  },
  royal: {
    tag: 'Royal',
    words: ['king', 'royal', 'crown', 'legend', 'queen', 'emperor', 'empire', 'gold', 'golden', 'elite', 'champion', 'titan', 'spartan', 'warrior'],
    icon: 'M3 8l4 4 5-7 5 7 4-4-2 11H5z',
  },
  grid: {
    tag: 'Cyber',
    words: ['cyber', 'tech', 'pixel', 'neon', 'glitch', 'digital', 'matrix', 'robo', 'bot', 'byte', 'esports', 'gaming'],
    icon: 'M7 7h10v10H7zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  },
  beast: {
    tag: 'Beast',
    words: ['wolf', 'hawk', 'falcon', 'raptor', 'panther', 'kraken', 'tiger', 'lion', 'eagle', 'shark', 'beast', 'bull', 'bear', 'claw', 'fang', 'army'],
    icon: 'M6 4c2 5 2 11-1 16M11 3c2 5 2 12-1 18M16 4c2 5 2 11-1 16',
  },
};
export function teamFx(name: string): string {
  const words = String(name || '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((w) => w.replace(/s$/, ''));
  for (const w of words)
    for (const [k, fx] of Object.entries(TEAM_FX)) if (fx.words.some((x) => x === w || x === w + 's' || x.replace(/s$/, '') === w)) return k;
  // No theme word: a theme picked from the name itself, so a team always keeps the same one.
  const keys = Object.keys(TEAM_FX);
  const h = [...String(name || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return name ? keys[h % keys.length] : '';
}
export const fxClass = (name: string) => {
  const k = teamFx(name);
  return k ? ` fx fx-${k}` : '';
};

/** Team name with its emblem and a WC badge; `fx` adds the theme tag (leaderboards). */
export function TeamName({ t, fx, size = 22 }: { t: Pick<TeamRef, 'name' | 'wildCard' | 'logoUrl'>; fx?: boolean; size?: number }) {
  const k = fx ? teamFx(t.name) : '';
  return (
    <span className="tn">
      <Avatar name={t.name} logoUrl={t.logoUrl} size={size} />
      <span>{t.name}</span>
      {t.wildCard ? (
        <>
          {' '}
          <span className="badge b-wc">WC</span>
        </>
      ) : null}
      {k ? (
        <>
          {' '}
          <span className={`fxtag fx-${k}`} title={`${TEAM_FX[k].tag} team`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={TEAM_FX[k].icon} />
            </svg>
            <b>{TEAM_FX[k].tag}</b>
          </span>
        </>
      ) : null}
    </span>
  );
}

export const Booyah = () => <img className="boo-ic" src="/booyah.png" alt="Booyahs" title="Booyahs" />;

/** The groups a stage ranks (a paired stage's lobbies are only rooms). */
export const unitsOf = (st: CStage) => st.groups.filter((g) => g.kind !== 'lobby');
/** A group's games: a pool of a paired stage plays in the lobbies its teams share. */
export const gamesOf = (st: CStage, g: CGroup) =>
  g.kind === 'pool'
    ? st.groups.filter((x) => x.kind === 'lobby' && x.teams.some((t) => g.teams.some((y) => y.id === t.id))).flatMap((x) => x.matches)
    : g.matches;
/** Grand Final ranking: one group → its table; several groups → every finalist ranked together on total points. */
export function finalRows(st: CStage): StandingRow[] {
  const u = unitsOf(st);
  if (u.length === 1) return u[0].standings;
  return u
    .flatMap((g) => g.standings)
    .slice()
    .sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0) || b.points - a.points || b.booyahs - a.booyahs || b.placePts - a.placePts || b.kills - a.kills)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Points of one team match by match (opened by clicking the team on a leaderboard). */
function MatchBreakdown({ st, g, teamId, cols }: { st: CStage; g: CGroup; teamId: string; cols: number }) {
  const done = gamesOf(st, g).filter((m) => m.resultStatus === 'APPROVED' && m.results.length);
  if (st.kind === 'cs')
    return (
      <tr className="lb-detail">
        <td colSpan={cols}>
          {done.length ? (
            <table className="mini">
              <thead>
                <tr>
                  <th>Game</th>
                  <th>Rounds</th>
                  <th>Kills</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {done.map((m) => {
                  const r = m.results.find((x) => x.teamId === teamId);
                  const o = m.results.find((x) => x.teamId !== teamId);
                  const won = (r?.rounds ?? 0) > (o?.rounds ?? 0);
                  return (
                    <tr key={m.id} className={won ? 'boo' : undefined}>
                      <td>Game {m.no}</td>
                      <td>
                        {r?.rounds ?? 0}–{o?.rounds ?? 0}
                      </td>
                      <td>{r?.kills ?? 0}</td>
                      <td>
                        <b>{won ? 'Won' : 'Lost'}</b>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <span className="muted small">No games played yet.</span>
          )}
        </td>
      </tr>
    );
  if (!done.length)
    return (
      <tr className="lb-detail">
        <td colSpan={cols}>
          <span className="muted small">No approved matches yet.</span>
        </td>
      </tr>
    );
  return (
    <tr className="lb-detail">
      <td colSpan={cols}>
        <table className="mini">
          <thead>
            <tr>
              <th>Match</th>
              <th>Map</th>
              <th>Position</th>
              <th>Pos pts</th>
              <th>Kills</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {done.map((m) => {
              const r = m.results.find((x) => x.teamId === teamId);
              if (!r)
                return (
                  <tr key={m.id}>
                    <td>M{m.no}</td>
                    <td>{m.map}</td>
                    <td colSpan={4} className="muted">
                      Not in this match
                    </td>
                  </tr>
                );
              if (r.noShow)
                return (
                  <tr key={m.id}>
                    <td>M{m.no}</td>
                    <td>{m.map}</td>
                    <td className="ns">No-show</td>
                    <td>0</td>
                    <td>0</td>
                    <td>
                      <b>0</b>
                    </td>
                  </tr>
                );
              const pp = r.place ? (PLACEMENT_POINTS[r.place - 1] ?? 0) : 0;
              return (
                <tr key={m.id} className={r.place === 1 ? 'boo' : undefined}>
                  <td>M{m.no}</td>
                  <td>{m.map}</td>
                  <td>
                    #{r.place}
                    {r.place === 1 ? ' · Booyah' : ''}
                  </td>
                  <td>{pp}</td>
                  <td>{r.kills}</td>
                  <td>
                    <b>{pp + r.kills}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </td>
    </tr>
  );
}

/** Which team rows are open (click a team to see its points per match). */
function useOpen() {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return { open, toggle };
}

function LbRow({
  st,
  g,
  r,
  rank,
  cls,
  group,
  open,
  toggle,
}: {
  st: CStage;
  g: CGroup;
  r: StandingRow;
  rank: number;
  cls: string;
  group?: string;
  open: boolean;
  toggle: () => void;
}) {
  const cs = st.kind === 'cs';
  const cols = (group !== undefined ? 1 : 0) + (cs ? 5 : 6);
  return (
    <>
      <tr className={`lb-row ${cls}${open ? ' open' : ''}${fxClass(r.team.name)}`} onClick={toggle} title="Show points for each match">
        <td className="rk">{rank}</td>
        <td>
          <span className="lb-caret">{open ? '▾' : '▸'}</span> <TeamName t={r.team} fx />
        </td>
        {group !== undefined ? <td>{group}</td> : null}
        {cs ? (
          <>
            <td>{r.wins ?? 0}</td>
            <td>
              {r.rounds ?? 0}–{r.roundsLost ?? 0}
            </td>
            <td className="pts">
              <b>{r.kills}</b>
            </td>
          </>
        ) : (
          <>
            <td>{r.booyahs}</td>
            <td>{r.placePts}</td>
            <td>{r.kills}</td>
            <td className="pts">
              <b>{r.points}</b>
            </td>
          </>
        )}
      </tr>
      {open ? <MatchBreakdown st={st} g={g} teamId={r.teamId} cols={cols} /> : null}
    </>
  );
}

const Head = ({ cs, group }: { cs: boolean; group?: boolean }) => (
  <thead>
    <tr>
      <th>#</th>
      <th>Team</th>
      {group ? <th>Group</th> : null}
      {cs ? (
        <>
          <th>Games won</th>
          <th>Rounds</th>
          <th>Kills</th>
        </>
      ) : (
        <>
          <th title="Booyahs">
            <Booyah />
          </th>
          <th>Pos pts</th>
          <th>Kills</th>
          <th>Total</th>
        </>
      )}
    </tr>
  </thead>
);

/** Row highlight: qualifying teams (Top N while the stage runs, the real qualifiers once done); the final's podium. */
function rowClass(st: CStage, r: StandingRow, q: Set<string>) {
  if (st.final) return st.status === 'done' && r.rank <= 3 ? `podium p${r.rank}` : '';
  if (st.status === 'done') return q.has(r.teamId) ? 'q' : '';
  return r.rank <= (st.kind === 'cs' ? 1 : (st.topN ?? 0)) ? 'q' : '';
}

export function StandingsTable({ st, g }: { st: CStage; g: CGroup }) {
  const { open, toggle } = useOpen();
  if (g.kind === 'lobby') return null;
  const q = new Set(st.qualified.map((x) => x.id));
  const ms = gamesOf(st, g);
  const done = ms.filter((m) => m.resultStatus === 'APPROVED').length;
  const waiting = ms.filter((m) => m.resultStatus === 'SUBMITTED').length;
  const cs = st.kind === 'cs';
  return (
    <div className="card lb">
      <div className="row between">
        <h3>{g.name}</h3>
        <span className="muted small">
          {done}/{ms.length} {cs ? 'games' : 'matches'}
          {cs ? ` · best of ${st.bestOf ?? 1}` : ''}
          {waiting ? ` · ${waiting} result${waiting > 1 ? 's' : ''} being checked` : ''}
        </span>
      </div>
      <div className="tw">
        <table>
          <Head cs={cs} />
          <tbody>
            {g.standings.map((r) => (
              <LbRow key={r.teamId} st={st} g={g} r={r} rank={r.rank} cls={rowClass(st, r, q)} open={open.has(r.teamId)} toggle={() => toggle(r.teamId)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Every team in the stage ranked together (points, then the tie-breakers). */
export function OverallTable({ st }: { st: CStage }) {
  const { open, toggle } = useOpen();
  const cs = st.kind === 'cs';
  const rows = unitsOf(st)
    .flatMap((g) => g.standings.map((r) => ({ r, g })))
    .sort(
      (a, b) =>
        (b.r.wins ?? 0) - (a.r.wins ?? 0) || b.r.points - a.r.points || b.r.booyahs - a.r.booyahs || b.r.placePts - a.r.placePts || b.r.kills - a.r.kills,
    );
  return (
    <div className="card lb">
      <div className="tw">
        <table>
          <Head cs={cs} group />
          <tbody>
            {rows.map(({ r, g }, i) => (
              <LbRow key={r.teamId} st={st} g={g} r={r} rank={i + 1} cls="" group={g.name} open={open.has(r.teamId)} toggle={() => toggle(r.teamId)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Champion Rush state of the Grand Final (shown above the tables). */
export function RushNotice({ st }: { st: CStage }) {
  const g = st.final ? unitsOf(st).find((x) => x.rush) : undefined;
  if (!g?.rush) return null;
  const name = (id: string) => g.teams.find((t) => t.id === id)?.name ?? '';
  return (
    <div className="notice" style={{ marginBottom: 12 }}>
      <b>Champion Rush · target {g.rush.target} points.</b>{' '}
      {g.rush.champion
        ? `${name(g.rush.champion)} won a Booyah on match point in Match ${g.rush.wonIn} and is the champion.`
        : g.rush.matchPoint.length
          ? `On match point: ${g.rush.matchPoint.map(name).join(', ')}. The first of them to win a Booyah is the champion.`
          : 'No team has reached the target yet.'}
    </div>
  );
}

interface PlayerRow {
  rank: number;
  name: string;
  team: string;
  matches: number;
  kills: number;
  best: number;
  sub: boolean;
}
export function PlayerBoard({ slug }: { slug: string }) {
  const [rows, setRows] = useState<PlayerRow[] | null>(null);
  useEffect(() => {
    api<PlayerRow[]>(`/tournaments/${slug}/players`).then(setRows, () => setRows([]));
  }, [slug]);
  if (!rows) return <p className="muted">Loading…</p>;
  if (!rows.length) return <p className="muted">Player kills appear here once results come from screenshots with player names.</p>;
  return (
    <div className="card lb">
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>In Game Name</th>
              <th>Team</th>
              <th>Matches</th>
              <th>Best</th>
              <th>Elims</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((r) => (
              <tr key={`${r.team}:${r.name}`}>
                <td>{r.rank}</td>
                <td>
                  {r.name}
                  {r.sub ? <span className="muted small"> (sub)</span> : null}
                </td>
                <td>{r.team}</td>
                <td>{r.matches}</td>
                <td>{r.best}</td>
                <td>
                  <b>{r.kills}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Champion({ st }: { st: CStage }) {
  if (!st.final || st.status !== 'done') return null;
  const r = finalRows(st);
  if (!r[0]) return null;
  return (
    <>
      <div className="champion">
        <span className="muted">🏆 Champion</span>
        <b>{r[0].team.name}</b>
        <span>
          {r[0].wins !== undefined ? `won the final ${r[0].wins}–${r[1]?.wins ?? 0}` : `${r[0].points} points`}
          {r[1] ? ` · 2nd ${r[1].team.name}` : ''}
          {r[0].wins === undefined && r[2] ? ` · 3rd ${r[2].team.name}` : ''}
        </span>
      </div>
      <br />
    </>
  );
}

/** staff: also the UID and whether the read name was checked (admin dashboard). */
export function MatchResultTable({ m, staff = false }: { m: CMatch; staff?: boolean }) {
  if (m.results.some((r) => r.rounds != null))
    return (
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Team</th>
              <th>Rounds won</th>
              <th>Kills</th>
            </tr>
          </thead>
          <tbody>
            {m.results.map((r) => (
              <tr key={r.teamId} className={r.rounds === 4 ? 'q' : undefined}>
                <td>
                  {r.team.name} {r.rounds === 4 ? '🏆' : null}
                </td>
                <td>
                  <b>{r.rounds}</b>
                </td>
                <td>{r.kills}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div className="tw">
      <table>
        <thead>
          <tr>
            <th>Pos</th>
            <th>Team</th>
            <th>In Game Name</th>
            {staff ? <th>UID</th> : null}
            <th>Elims</th>
            {staff ? <th>Check</th> : null}
            <th>Team kills</th>
            <th>Pos pts</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {m.results.flatMap((r) => {
            const ps = r.players.length ? r.players : [null];
            return ps.map((p, i) => (
              <tr key={r.teamId + ':' + i}>
                {i === 0 ? (
                  <>
                    <td rowSpan={ps.length}>{r.noShow ? 'No-show' : r.place}</td>
                    <td rowSpan={ps.length}>{r.team.name}</td>
                  </>
                ) : null}
                <td>{p ? p.name + (p.sub ? ' (sub)' : '') : <span className="muted">—</span>}</td>
                {staff ? <td className="small">{p?.uid ?? ''}</td> : null}
                <td>{p ? p.kills : ''}</td>
                {staff ? <td>{!p ? '' : p.sub ? <span className="badge b-warn">substitute</span> : p.verified === false ? <span className="badge b-warn">not checked</span> : '✅'}</td> : null}
                {i === 0 ? (
                  <>
                    <td rowSpan={ps.length}>{r.noShow ? 0 : r.kills}</td>
                    <td rowSpan={ps.length}>{r.noShow ? 0 : r.points - r.kills}</td>
                    <td rowSpan={ps.length}>
                      <b>{r.points}</b>
                    </td>
                  </>
                ) : null}
              </tr>
            ));
          })}
        </tbody>
      </table>
    </div>
  );
}

export const resultLabel = (m: CMatch) => RESULT_LABEL[m.resultStatus];
