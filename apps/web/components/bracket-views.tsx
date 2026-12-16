'use client';
// The public Bracket page: the demo site's tabs (Summary, Road map, Poster, Wild Card entry, one tab per stage),
// with the same markup and CSS classes (cb-*, rm-*, lx-*, rt-*, pool) so it looks the same.
import Link from 'next/link';
import { Fragment, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { isTeamDevice } from '@/lib/team-flag';
import { Avatar, fmtDate } from '@/lib/look';
import type { CGroup, Competition, CPlanRow, CStage, StandingRow } from '@/lib/competition';
import { finalRows, gamesOf, TeamName, unitsOf } from './competition-views';

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
const qualText = (topN: number | null, extra: number) => `Top ${topN ?? 0}${extra ? ` + ${extra} best ${ordinal((topN ?? 0) + 1)}` : ''}`;
const approved = (g: { matches: { resultStatus: string }[] }) => g.matches.filter((m) => m.resultStatus === 'APPROVED').length;

/** The stage built from plan row i (template rows by key, others by position); null while not published. */
export function stageOf(c: Competition, i: number): CStage | null {
  const ps = c.plan[i];
  const st = ps?.key ? c.stages.find((s) => s.tpl === ps.key) : c.stages[i];
  return st && st.status !== 'draft' ? st : null;
}
const stageNo = (c: Competition, st: CStage) => c.stages.indexOf(st);
const unitCount = (ps: CPlanRow) => ps.units ?? ps.sizes.length;
const isTpl = (c: Competition) => c.plan.some((p) => p.key);
/** Teams entering the tournament: the open slots plus every Wild Card. */
const entrants = (c: Competition) =>
  (isTpl(c) ? c.plan.filter((p) => p.entry === 'slots').reduce((a, p) => a + p.entering, 0) : (c.plan[0]?.entering ?? 0)) +
  c.plan.reduce((a, p) => a + (p.wcJoin || 0), 0);
const nextName = (c: Competition, i: number) => {
  const ps = c.plan[i];
  return (ps.key ? c.plan.find((p) => p.from?.includes(ps.key!)) : c.plan[i + 1])?.name ?? 'next stage';
};
const firstDate = (st: CStage) => {
  const d = st.groups
    .flatMap((g) => g.matches.map((m) => m.scheduledAt))
    .filter(Boolean)
    .sort()[0];
  return d ? fmtDate(d) : '';
};
const scoreText = (r: StandingRow) => (r.wins !== undefined ? `${r.wins} W` : r.points);

/** The logged-in team on this device (glows on the bracket), if any. */
function useMyTeamCode() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    if (!isTeamDevice()) return;
    api<{ code: string }>('/team/me').then(
      (t) => setCode(t.code),
      () => setCode(null),
    );
  }, []);
  return code;
}

const TROPHY = (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="tg" x1="0" x2="1">
        <stop offset="0" stopColor="#b9adff" />
        <stop offset=".5" stopColor="#7b61ff" />
        <stop offset="1" stopColor="#5a43d6" />
      </linearGradient>
    </defs>
    <path
      fill="url(#tg)"
      d="M18 6h28v6h10v6c0 8-6 14-13 15a14 14 0 0 1-8 7v7h9v7H20v-7h9v-7a14 14 0 0 1-8-7C14 32 8 26 8 18v-6h10zm-4 12c0 4 3 8 6 9V18zm36 0h-6v9c3-1 6-5 6-9z"
    />
  </svg>
);

export function BracketView({ c, phase, organiser }: { c: Competition; phase: string; organiser?: string | null }) {
  const [query, setQuery] = useState('');
  const me = useMyTeamCode();
  const wc = phase === 'wc';
  const stIdx = /^\d+$/.test(phase) ? Number(phase) : -1;
  const st = stIdx >= 0 ? (c.stages[stIdx] ?? null) : null;
  const wcPlan = c.plan.find((x) => x.wcJoin);
  const tabs = (
    <div className="ph-tabs">
      <Link href="/bracket" className={phase === 'summary' ? 'on' : ''}>
        <b>Summary</b>
        <span>{c.stages.length ? `${entrants(c)} teams` : 'Coming soon'}</span>
      </Link>
      <Link href="/bracket?phase=road" className={phase === 'road' ? 'on' : ''}>
        <b>Road map</b>
        <span>Top to bottom</span>
      </Link>
      <Link href="/bracket?phase=poster" className={phase === 'poster' ? 'on' : ''}>
        <b>Poster</b>
        <span>Wide view</span>
      </Link>
      {wcPlan ? (
        <Link href="/bracket?phase=wc" className={wc ? 'on' : ''}>
          <b>★ Wild Card entry</b>
          <span>Route into {wcPlan.name}</span>
        </Link>
      ) : null}
      {c.stages.map((x, i) => {
        const ps = c.plan.find((p) => (p.key ? p.key === x.tpl : p.index === i));
        return (
          <Link key={x.id} href={`/bracket?phase=${i}`} className={st === x ? 'on' : ''}>
            <b>
              <i className={`dot-${x.status}`} />
              {x.name}
              {x.wildCardsJoining ? (
                <>
                  {' '}
                  <em className="lx-wc-tag">★ WC</em>
                </>
              ) : null}
            </b>
            <span>
              {x.final && unitsOf(x).length === 1
                ? `${unitsOf(x)[0].teams.length} teams`
                : x.kind === 'cs'
                  ? `${unitsOf(x).length} pairs`
                  : `${unitsOf(x).length} groups`}
              {x.wildCardsJoining ? ` · +${x.wildCardsJoining} Wild Cards` : ''}
              {ps?.path && ps.path !== 'main' ? ` · ${ps.path === 'wc' ? 'Wild Card' : 'Underdog'} lane` : ''}
            </span>
          </Link>
        );
      })}
    </div>
  );
  const search =
    c.stages.length && !wc ? (
      <div className="ph-search">
        <input type="search" placeholder="Search your team" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search team" />
      </div>
    ) : null;
  return (
    <>
      <div className="row between ph-bar">
        {tabs}
        {search}
      </div>
      {wc ? (
        <WcRoute c={c} />
      ) : phase === 'poster' ? (
        <Poster c={c} me={me} organiser={organiser ?? ''} />
      ) : phase === 'road' ? (
        <Roadmap c={c} />
      ) : st ? (
        <Pools c={c} st={st} q={query} me={me} />
      ) : (
        <>
          <ColBracket c={c} q={query} me={me} />
          <FinalStandings c={c} />
        </>
      )}
    </>
  );
}

/** Column bracket: one column per stage; each box is a group with its top teams and points. */
function ColBracket({ c, q: query, me }: { c: Competition; q: string; me: string | null }) {
  const q = query.trim().toLowerCase();
  const MAXBOX = 8;
  const hasMe = (g: CGroup) => !!me && g.teams.some((t) => t.code === me);
  const hit = (name: string) => !!q && name.toLowerCase().includes(q);
  return (
    <div className="cb-scroll">
      <div className="cb">
        {c.plan.map((ps, i) => {
          const b = stageOf(c, i);
          const topN = b && !b.final ? (b.kind === 'cs' ? 1 : b.topN) : ps.topN;
          const head = ps.final
            ? ps.kind === 'cs'
              ? `Best of ${ps.bestOf ?? 1}`
              : `MT ${ps.matches}`
            : ps.kind === 'cs'
              ? `Pairs · best of ${ps.bestOf ?? 1}`
              : `Top ${topN} · MT ${ps.matches}`;
          let boxes: React.ReactNode;
          if (b) {
            const list = unitsOf(b).map((g, gi) => ({ g, gi }));
            const hits = list.filter((x) => hasMe(x.g) || (q && x.g.teams.some((t) => hit(t.name))));
            const pick = (hits.length ? hits.concat(list.filter((x) => !hits.includes(x))) : list).slice(0, ps.final ? list.length : MAXBOX);
            const show = ps.final ? 12 : b.kind === 'cs' ? 2 : Math.min(3, topN || 3);
            boxes = (
              <>
                {pick.map(({ g, gi }) => {
                  const done = approved({ matches: gamesOf(b, g) });
                  const rows = g.standings;
                  const top = rows.slice(0, show);
                  const extra = me && !top.some((r) => r.team.code === me) ? rows.find((r) => r.team.code === me) : undefined;
                  const line = (r: StandingRow) => {
                    const q2 = !ps.final && r.rank <= (topN ?? 0);
                    const mine = r.team.code === me;
                    return (
                      <div key={r.teamId} className={`cb-row${mine ? ' me' : ''}${hit(r.team.name) ? ' hit' : ''}`}>
                        <span className="cb-seed">{r.rank}</span>
                        <TeamName t={r.team} />
                        <b className={q2 || (ps.final && r.rank === 1 && b.status === 'done') ? 'on' : ''}>{done ? scoreText(r) : '–'}</b>
                      </div>
                    );
                  };
                  return (
                    <div key={g.id} className="cb-box">
                      <span className="cb-no">{ps.final ? '★' : gi + 1}</span>
                      <Link className="cb-h" href={`/leaderboard?stage=${stageNo(c, b)}`}>
                        {g.name}{' '}
                        <span>
                          {done}/{gamesOf(b, g).length}
                        </span>
                      </Link>
                      {top.map(line)}
                      {extra ? (
                        <>
                          <div className="cb-gap">⋯</div>
                          {line(extra)}
                        </>
                      ) : null}
                      {!ps.final && g.teams.length > show ? <div className="cb-more">+{g.teams.length - show} more teams</div> : null}
                    </div>
                  );
                })}
                {!ps.final && list.length > MAXBOX ? (
                  <Link className="cb-all" href={`/bracket?phase=${stageNo(c, b)}`}>
                    Show all {list.length} groups →
                  </Link>
                ) : null}
              </>
            );
          } else {
            const units = unitCount(ps);
            const n = ps.final ? 1 : Math.min(units, 4);
            const unitWord = ps.kind === 'cs' ? 'Pair' : 'Group';
            boxes = (
              <>
                {Array.from({ length: n }, (_, k) => (
                  <div key={k} className="cb-box tbd">
                    <span className="cb-no">{ps.final ? '★' : k + 1}</span>
                    <div className="cb-h">
                      {ps.final ? ps.name : `${unitWord} ${k + 1}`} <span>TBD</span>
                    </div>
                    {[0, 1].map((x) => (
                      <div key={x} className="cb-row">
                        <span className="cb-seed">–</span>
                        <span className="muted">To be decided</span>
                        <b>–</b>
                      </div>
                    ))}
                  </div>
                ))}
                {!ps.final && units > n ? (
                  <div className="cb-more">
                    +{units - n} more {unitWord.toLowerCase()}s
                  </div>
                ) : null}
              </>
            );
          }
          return (
            <div key={i} className={`cb-col${ps.final ? ' final' : ''}`}>
              <div className="cb-pill">
                {ps.name} <em>({head})</em>
              </div>
              {ps.path && ps.path !== 'main' ? <div className="cb-wc">{ps.path === 'wc' ? '★ Wild Card lane' : 'Underdog lane'}</div> : null}
              {ps.wcJoin && ps.entry !== 'wc' ? <div className="cb-wc">★ {ps.wcJoin} Wild Cards join</div> : null}
              {boxes}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Roadmap: the whole tournament, top to bottom. */
export function Roadmap({ c }: { c: Competition }) {
  const rows = c.plan;
  return (
    <div className="rm">
      {rows.map((ps, i) => {
        const b = stageOf(c, i);
        const live = b?.status === 'published';
        const done = b?.status === 'done';
        const entering = b ? unitsOf(b).reduce((a, g) => a + g.teams.length, 0) : ps.entering;
        const groups = b ? unitsOf(b).length : unitCount(ps);
        const cs = ps.kind === 'cs';
        const topN = cs ? 1 : (ps.topN ?? 0);
        const extra = ps.extra || 0;
        const adv = b && done && !ps.final ? b.qualified.length : ps.advancing;
        const state = done ? ['Completed', 'b-ok'] : live ? ['Live', 'b-bad'] : b ? ['Draft', 'b-warn'] : ['Coming up', ''];
        const champ = b && ps.final && done ? finalRows(b)[0] : null;
        const date = b ? firstDate(b) : '';
        return (
          <Fragment key={i}>
            <div className={`rm-step${live ? ' live' : ''}${done ? ' done' : ''}${ps.final ? ' final' : ''}`}>
              <div className="rm-no">{ps.final ? '★' : String(i + 1).padStart(2, '0')}</div>
              <div className="rm-card">
                <div className="rm-main">
                  <div className="rm-name">
                    {ps.name} <span className={`badge ${state[1]}`}>{state[0]}</span>
                    {ps.path && ps.path !== 'main' ? <span className="badge b-wc">{ps.path === 'wc' ? 'Wild Card lane' : 'Underdog lane'}</span> : null}
                  </div>
                  <div className="rm-facts">
                    <span>
                      <b>{entering}</b> teams
                    </span>
                    <span>
                      <b>{groups}</b> {cs ? `pair${groups > 1 ? 's' : ''}` : `group${groups > 1 ? 's' : ''}`}
                      {ps.kind === 'paired' ? ' (paired lobbies)' : ''}
                    </span>
                    <span>
                      <b>{cs ? `Best of ${ps.bestOf ?? 1}` : `MT ${ps.matches}`}</b> {cs ? '' : 'matches each'}
                    </span>
                    {date ? <span>{date}</span> : null}
                    {ps.final && (ps.mode === 'rush' || c.format.finalMode === 'rush') ? (
                      <span>Champion Rush · {ps.rushTarget ?? c.format.rushTarget} pts</span>
                    ) : null}
                  </div>
                </div>
                <div className="rm-out">
                  {ps.final ? (
                    champ ? (
                      <>
                        <span className="rm-champ">Champion</span>
                        <TeamName t={champ.team} />
                      </>
                    ) : (
                      <>
                        <span className="rm-champ">Champion</span>
                        <span className="muted">To be decided</span>
                      </>
                    )
                  ) : (
                    <>
                      <span className="rm-top">{cs ? 'Winner' : `Top ${topN}`}</span>
                      <span className="muted small">
                        {cs ? 'of each pair goes through' : `per group qualify${extra ? ` + ${extra} best ${ordinal(topN + 1)}` : ''}`}
                      </span>
                    </>
                  )}
                </div>
                {b ? (
                  <Link className="btn ghost small" href={`/bracket?phase=${stageNo(c, b)}`}>
                    View
                  </Link>
                ) : null}
              </div>
              {ps.wcJoin ? (
                <div className="rm-wc">
                  <b>★ {ps.wcJoin} Wild Cards</b>
                  <span>{ps.entry === 'wc' ? 'start here' : 'join here'}</span>
                </div>
              ) : null}
            </div>
            {ps.final ? null : (
              <div className="rm-link">
                <i />
                <span>
                  <b>{adv}</b> teams advance
                  {ps.from === undefined ? '' : ` to ${nextName(c, i)}`}
                  {extra && !(b && done) ? ` (Top ${topN} of every group + the ${extra} best ${ordinal(topN + 1)}-placed teams)` : ''}
                </span>
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

/** One stage's groups (start.gg-style pool list): status, leading/qualified chips, "+N more". */
function Pools({ c, st, q: query, me }: { c: Competition; st: CStage; q: string; me: string | null }) {
  const q = query.trim().toLowerCase();
  const i = c.plan.findIndex((p) => (p.key ? p.key === st.tpl : p.index === stageNo(c, st)));
  const ps = c.plan[i];
  const units = unitsOf(st);
  const cs = st.kind === 'cs';
  const statusOf = (g: CGroup) => {
    const ms = gamesOf(st, g).filter((m) => m.resultStatus !== 'SKIPPED');
    const d = ms.filter((m) => m.resultStatus === 'APPROVED').length;
    return d === ms.length && ms.length ? ['Complete', 'b-ok'] : d ? ['In progress', 'b-acc'] : ['Not started', ''];
  };
  const groups = units.filter((g) => !q || g.teams.some((t) => t.name.toLowerCase().includes(q)));
  const qualified = new Set(st.qualified.map((t) => t.id));
  const adv = st.final
    ? 'Final ranking'
    : cs
      ? `Pair winners → ${i >= 0 ? nextName(c, i) : 'next stage'}`
      : `${qualText(st.topN, ps?.extra ?? 0)}/group → ${i >= 0 ? nextName(c, i) : 'next stage'}`;
  const show = st.final ? 12 : cs ? 2 : (st.topN ?? 3);
  return (
    <>
      <div className="card glass ph-head">
        <div className="row between">
          <div>
            <h2 style={{ margin: 0 }}>{st.name}</h2>
            <div className="ph-facts">
              <span>
                {units.length} {cs ? 'pair' : 'group'}
                {units.length > 1 ? 's' : ''}
              </span>
              <span>{units.reduce((a, g) => a + g.teams.length, 0)} teams</span>
              {st.wildCardsJoining ? <span>incl. {st.wildCardsJoining} Wild Cards</span> : null}
              {cs ? <span>Best of {st.bestOf ?? 1}</span> : null}
              <span>{adv}</span>
            </div>
          </div>
          <span className={`badge ${st.status === 'done' ? 'b-ok' : 'b-acc'}`}>{st.status === 'done' ? 'Complete' : 'Live'}</span>
        </div>
      </div>
      {groups.length ? (
        groups.map((g) => {
          const rows = g.standings;
          const [sl, sc] = statusOf(g);
          const hit = (name: string) => !!q && name.toLowerCase().includes(q);
          const ids = [...rows.slice(0, show), ...rows.filter((r) => hit(r.team.name) || r.team.code === me)]
            .map((r) => r.teamId)
            .filter((v, k, a) => a.indexOf(v) === k);
          const played = gamesOf(st, g).some((m) => m.resultStatus === 'APPROVED');
          return (
            <div key={g.id} className={`pool${g.teams.some((t) => t.code === me) ? ' mine' : ''}`}>
              <div className="pool-h">
                <b>{g.name}</b>
                <span className={`badge ${sc}`}>{sl}</span>
                <Link className="small" href={`/leaderboard?stage=${stageNo(c, st)}`}>
                  Full table →
                </Link>
              </div>
              <div className="chips">
                {ids.map((id) => {
                  const r = rows.find((x) => x.teamId === id)!;
                  const up = st.status === 'done' && qualified.has(id);
                  const lead = !st.final && r.rank <= (cs ? 1 : (st.topN ?? 0));
                  const win = st.final && r.rank === 1 && st.status === 'done';
                  return (
                    <span
                      key={id}
                      className={`tchip${up || win ? ' up' : lead && st.status !== 'done' ? ' lead' : ''}${hit(r.team.name) ? ' hit' : ''}${r.team.code === me ? ' me' : ''}`}
                    >
                      <Avatar name={r.team.name} logoUrl={r.team.logoUrl} size={18} />
                      <span>{r.team.name}</span>
                      {r.team.wildCard ? <b className="lx-wcchip">WC</b> : null}
                      {played ? <em>{scoreText(r)}</em> : null}
                      {up ? <i>→</i> : null}
                    </span>
                  );
                })}
                {rows.length > ids.length ? <span className="more">+{rows.length - ids.length} more</span> : null}
              </div>
            </div>
          );
        })
      ) : (
        <p className="muted">No group has a team called “{query}”.</p>
      )}
    </>
  );
}

/** Final placements under the bracket once the Grand Final is done. */
function FinalStandings({ c }: { c: Competition }) {
  const last = c.stages.find((s) => s.final);
  if (!last || last.status !== 'done') return null;
  const rows = finalRows(last);
  const cs = last.kind === 'cs';
  const medal = ['🥇', '🥈', '🥉'];
  return (
    <>
      <h2 style={{ marginTop: 26 }}>Final standings</h2>
      <div className="card glass">
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>Place</th>
                <th>Team</th>
                {cs ? <th>Games won</th> : <th>Booyahs</th>}
                <th>Kills</th>
                {cs ? null : <th>Points</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.teamId} className={r.rank <= 3 ? `podium p${r.rank}` : undefined}>
                  <td className="rk">{medal[r.rank - 1] || ordinal(r.rank)}</td>
                  <td>
                    <TeamName t={r.team} />
                  </td>
                  <td>{cs ? (r.wins ?? 0) : r.booyahs}</td>
                  <td>{r.kills}</td>
                  {cs ? null : (
                    <td>
                      <b>{r.points}</b>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/** Two-lane route: Wild Card entry above, main tournament below, a gold line where the Wild Cards join. */
function WcRoute({ c }: { c: Competition }) {
  const p = c.plan;
  const n = p.length;
  const j = p.findIndex((x) => x.wcJoin);
  const js = j >= 0 ? p[j] : null;
  const wcN = js ? js.wcJoin : 0;
  const state = (i: number) => {
    const b = stageOf(c, i);
    return b ? (b.status === 'done' ? ['Completed', 'done'] : ['Live', 'live']) : ['Coming up', 'next'];
  };
  // Wild Card team names show only once their stage is published (before that they are private).
  const jb = j >= 0 ? stageOf(c, j) : null;
  const joined = jb ? unitsOf(jb).flatMap((g) => g.teams.filter((t) => t.wildCard)) : [];
  const cols = { gridTemplateColumns: `repeat(${n}, minmax(168px, 1fr))` };
  const cards = (ps: CPlanRow, i: number) => {
    const b = stageOf(c, i);
    const us = b ? unitsOf(b) : null;
    const sizes = us ? us.map((g) => g.teams.length) : ps.sizes;
    const labels = us ? us.map((g) => g.name) : sizes.map((_, k) => `${ps.kind === 'cs' ? 'Pair' : 'Group'} ${k + 1}`);
    const rule = ps.final ? 'Final ranking' : ps.kind === 'cs' ? 'winner goes through' : `${qualText(ps.topN, ps.extra)} qualify`;
    return (
      <>
        {sizes.slice(0, 2).map((z, k) => (
          <div key={k} className={`rt-card${i === j ? ' wc' : ''}`}>
            <b>{ps.final ? (sizes.length > 1 ? `${ps.name} · Group ${k + 1}` : ps.name) : labels[k]}</b>
            <span>
              {z} teams · {rule}
            </span>
          </div>
        ))}
        {sizes.length > 2 ? <div className="rt-more">+{sizes.length - 2} more</div> : null}
      </>
    );
  };
  return (
    <div className="rt">
      <div className="rt-scroll">
        <div className="rt-inner" style={{ ['--n' as string]: n }}>
          <div className="rt-lane wc">
            <div className="rt-lane-h">
              <b>★ Wild Card entry</b>
              <span>{wcN && js ? `${wcN} invited teams · they skip the early stages and join ${js.name}` : 'No Wild Cards set for this tournament'}</span>
            </div>
          </div>
          <div className="rt-grid" style={cols}>
            {p.map((ps, i) =>
              i === j && js ? (
                <div key={i} className="rt-wcbox">
                  <div className="rt-wcbox-h">
                    <b>Wild Card teams</b>
                    <span>{wcN} teams · invited by the organiser</span>
                  </div>
                  <div className="rt-chips">
                    {Array.from({ length: wcN }, (_, k) =>
                      joined[k] ? (
                        <span key={k} className="rt-chip named">
                          <Avatar name={joined[k].name} logoUrl={joined[k].logoUrl} size={18} />
                          {joined[k].name}
                        </span>
                      ) : (
                        <span key={k} className="rt-chip">
                          ★ Wild Card {k + 1}
                        </span>
                      ),
                    )}
                  </div>
                  <div className="rt-steps">
                    <span>Invite</span>
                    <i>→</i>
                    <span>Register</span>
                    <i>→</i>
                    <span>Approved</span>
                    <i>→</i>
                    <span>Placed in {js.name}</span>
                  </div>
                </div>
              ) : (
                <div key={i} />
              ),
            )}
          </div>
          {js ? (
            <div className="rt-grid rt-link-row" style={cols}>
              {p.map((ps, i) =>
                i === j ? (
                  <div key={i} className="rt-link">
                    <span className="rt-pill">
                      {wcN} WILD CARDS → {js.name.toUpperCase()}
                    </span>
                  </div>
                ) : (
                  <div key={i} />
                ),
              )}
            </div>
          ) : null}
          <div className="rt-lane main">
            <div className="rt-lane-h">
              <b>Main tournament</b>
              <span>
                {p[0]?.entering} teams entering · {p[n - 1]?.entering} in the Grand Final
              </span>
            </div>
          </div>
          <div className="rt-grid rt-stages" style={cols}>
            {p.map((ps, i) => {
              const [lbl, cls] = state(i);
              const us = unitCount(ps);
              return (
                <div key={i} className={`rt-col${i === j ? ' wc' : ''}`}>
                  <div className="rt-col-h">
                    <b>
                      {ps.name}
                      {i === j ? (
                        <>
                          {' '}
                          <em className="lx-wc-tag">★ +{wcN} WC</em>
                        </>
                      ) : null}
                    </b>
                    <span>
                      {ps.entering} teams · {us} {ps.kind === 'cs' ? 'pair' : 'group'}
                      {us > 1 ? 's' : ''} · <i className={`st-${cls}`}>{lbl}</i>
                    </span>
                  </div>
                  {cards(ps, i)}
                  {i === j ? (
                    <div className="rt-merge">
                      {ps.entering - wcN} qualified + {wcN} Wild Card{wcN > 1 ? 's' : ''}
                    </div>
                  ) : null}
                  {i < n - 1 ? (
                    <i className="rt-arrow" aria-hidden="true">
                      →
                    </i>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="small muted" style={{ margin: '10px 4px 0' }}>
        {joined.length && js
          ? `Wild Card teams are shown in their groups now that ${js.name} is published.`
          : `Wild Card team names stay private until the organiser places them and publishes ${js ? js.name : 'their stage'}.`}
      </p>
    </div>
  );
}

// ---------- poster: both halves of every stage meet at the Grand Final ----------
interface PGroup {
  id: string;
  label: string;
  rows: StandingRow[];
  all: StandingRow[];
  played: number;
  total: number;
  mine: boolean;
}
interface PCol {
  name: string;
  final: boolean;
  tbd: boolean;
  done: boolean;
  count: number;
  wc: number;
  idx: number;
  groups: PGroup[];
}

/** Elbow lines: each column's boxes → a spine → the next column toward the centre (mirrored on the right). */
function drawBracketLines() {
  const svg = document.querySelector<SVGSVGElement>('.lx-lines');
  const grid = document.querySelector<HTMLElement>('.lx-grid');
  if (!svg || !grid) return;
  const base = grid.getBoundingClientRect();
  const rects = (el: Element | null) => (el ? [...el.querySelectorAll('[data-col]')].map((b) => b.getBoundingClientRect()) : []);
  const L = [...grid.querySelectorAll('[data-side=L]')].map(rects);
  const R = [...grid.querySelectorAll('[data-side=R]')].map(rects).reverse();
  const C = rects(grid.querySelector('[data-side=C]')).slice(0, 1);
  svg.setAttribute('width', String(base.width));
  svg.setAttribute('height', String(base.height));
  const X = (v: number) => v - base.left;
  const Y = (r: DOMRect) => r.top + r.height / 2 - base.top;
  let d = '';
  const join = (a: DOMRect[], b: DOMRect[], dir: 1 | -1) => {
    if (!a.length || !b.length) return;
    const ax = dir > 0 ? Math.max(...a.map((r) => r.right)) : Math.min(...a.map((r) => r.left));
    const bx = dir > 0 ? Math.min(...b.map((r) => r.left)) : Math.max(...b.map((r) => r.right));
    const sx = (X(ax) + X(bx)) / 2;
    const ys: number[] = [];
    a.forEach((r) => {
      d += `M${X(dir > 0 ? r.right : r.left)} ${Y(r)}H${sx}`;
      ys.push(Y(r));
    });
    b.forEach((r) => {
      d += `M${sx} ${Y(r)}H${X(dir > 0 ? r.left : r.right)}`;
      ys.push(Y(r));
    });
    d += `M${sx} ${Math.min(...ys)}V${Math.max(...ys)}`;
  };
  for (let i = 0; i < L.length; i++) join(L[i], L[i + 1] || C, 1);
  for (let i = 0; i < R.length; i++) join(R[i], R[i + 1] || C, -1);
  svg.innerHTML = `<path d="${d}"/>`;
}

function Poster({ c, me, organiser }: { c: Competition; me: string | null; organiser: string }) {
  useEffect(() => {
    const draw = () => requestAnimationFrame(drawBracketLines);
    const sc = document.querySelector<HTMLElement>('.lx-scroll');
    if (sc) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2;
    draw();
    void document.fonts?.ready.then(draw);
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  });
  if (!c.stages.length)
    return (
      <div className="lx lx-empty">
        <h2 className="lx-title">{c.tournament.name}</h2>
        <p>The bracket appears when the first groups are published.</p>
      </div>
    );
  const cols: PCol[] = c.plan.map((ps, i) => {
    const st = stageOf(c, i);
    if (!st) return { name: ps.name, final: ps.final, tbd: true, done: false, count: unitCount(ps), wc: ps.wcJoin, idx: -1, groups: [] };
    const q = new Set(st.qualified.map((t) => t.id));
    const groups = unitsOf(st).map((g) => {
      const ms = gamesOf(st, g);
      const rows = g.standings;
      return {
        id: g.id,
        label: g.name,
        all: rows,
        rows: st.status === 'done' && !st.final ? rows.filter((r) => q.has(r.teamId)) : rows,
        played: ms.filter((m) => m.resultStatus === 'APPROVED').length,
        total: ms.length,
        mine: !!me && g.teams.some((t) => t.code === me),
      };
    });
    return {
      name: st.name,
      final: st.final,
      tbd: false,
      done: st.status === 'done',
      count: groups.length,
      wc: st.wildCardsJoining || 0,
      idx: stageNo(c, st),
      groups,
    };
  });
  const lastStage = c.stages.find((s) => s.final);
  const champ = lastStage && lastStage.status === 'done' ? finalRows(lastStage)[0] : null;
  const plate = (r: StandingRow, side: string, score: React.ReactNode, hi: boolean) => (
    <div key={r.teamId} className={`lx-plate ${side}${hi ? ' hi' : ''}${r.team.code === me ? ' me' : ''}${r.team.wildCard ? ' wc' : ''}`}>
      <Avatar name={r.team.name} logoUrl={r.team.logoUrl} size={22} />
      <span>{r.team.name}</span>
      {r.team.wildCard ? <b className="lx-wcchip">WC</b> : null}
      <i>{score}</i>
    </div>
  );
  const wcBlock = (col: PCol, side: string, rows: StandingRow[] | null, count: number) => (
    <div className={`lx-wc ${side}`}>
      <div className="lx-wc-h">★ Wild Card entry</div>
      {rows && rows.length ? (
        rows.map((r) => (
          <div key={r.teamId} className={`lx-plate ${side} wc${r.team.code === me ? ' me' : ''}`}>
            <Avatar name={r.team.name} logoUrl={r.team.logoUrl} size={22} />
            <span>{r.team.name}</span>
            <b className="lx-wcchip">WC</b>
          </div>
        ))
      ) : (
        <div className="lx-wc-n">
          +{count} Wild Card team{count === 1 ? '' : 's'}
        </div>
      )}
      <div className="lx-wc-to">Join {col.name} ↓</div>
    </div>
  );
  const block = (g: PGroup, col: PCol, side: string) => {
    const rows = col.done ? g.rows : g.all;
    return (
      <div key={g.id} className={`lx-blk${g.mine ? ' mine' : ''}`} data-col="">
        <div className="lx-lbl">
          {g.label}{' '}
          <em>
            {g.played}/{g.total}
          </em>
        </div>
        {rows.slice(0, 3).map((r) => plate(r, side, g.played ? scoreText(r) : '–', !!g.played && col.done))}
        {rows.length > 3 ? <div className="lx-more">+{rows.length - 3} more</div> : null}
      </div>
    );
  };
  const summary = (gs: PGroup[], col: PCol, side: string) => {
    const teams = gs.reduce((a, g) => a + g.all.length, 0);
    const q = col.done ? gs.reduce((a, g) => a + g.rows.length, 0) : null;
    const mine = gs.find((g) => g.mine);
    return (
      <>
        <Link className="lx-blk lx-sum" data-col="" href={`/bracket?phase=${col.idx}`}>
          <div className="lx-lbl">
            {gs.length} groups <em>View →</em>
          </div>
          <div className={`lx-plate ${side} hi`}>
            <span>Teams</span>
            <i>{teams}</i>
          </div>
          <div className={`lx-plate ${side}`}>
            <span>{q != null ? 'Qualified' : 'Playing'}</span>
            <i>{q != null ? q : '…'}</i>
          </div>
        </Link>
        {mine ? block(mine, col, side) : null}
      </>
    );
  };
  const tbd = (n: number, side: string) =>
    Array.from({ length: n }, (_, k) => (
      <div key={k} className="lx-blk tbd" data-col="">
        <div className="lx-lbl">TBD</div>
        <div className={`lx-plate ${side}`}>
          <span>Qualified teams</span>
          <i>–</i>
        </div>
      </div>
    ));
  const sideCols = (side: 'L' | 'R') =>
    cols
      .filter((col) => !col.final)
      .map((col) => {
        if (col.tbd) {
          const n = Math.ceil(col.count / 2);
          const k = side === 'L' ? n : col.count - n;
          const w = col.wc ? (side === 'L' ? Math.ceil(col.wc / 2) : Math.floor(col.wc / 2)) : 0;
          return {
            col,
            html: (
              <>
                {w ? wcBlock(col, side, null, w) : null}
                {tbd(Math.min(Math.max(k, 1), 3), side)}
              </>
            ),
          };
        }
        const half = Math.ceil(col.groups.length / 2);
        const gs = side === 'L' ? col.groups.slice(0, half) : col.groups.slice(half);
        const wcRows = col.wc ? gs.flatMap((g) => g.all.filter((r) => r.team.wildCard)) : [];
        return {
          col,
          html: (
            <>
              {wcRows.length ? wcBlock(col, side, wcRows, wcRows.length) : null}
              {gs.length > 3 ? summary(gs, col, side) : gs.map((g) => block(g, col, side))}
            </>
          ),
        };
      });
  const L = sideCols('L');
  const R = sideCols('R').reverse();
  const finalPlan = c.plan[c.plan.length - 1];
  const fst = c.stages.find((x) => x.final && x.status !== 'draft');
  const fAll = fst ? finalRows(fst) : null;
  const fPlayed = fst ? fst.groups.reduce((a, g) => a + approved(g), 0) : 0;
  const head = (col: PCol) => (
    <>
      {col.name}
      {col.wc ? <span className="lx-wc-tag"> ★ +{col.wc} WC</span> : null}
    </>
  );
  const year = (() => {
    const d = c.stages[0]?.groups[0]?.matches[0]?.scheduledAt;
    return new Date(d || Date.now()).getFullYear();
  })();
  return (
    <div className="lx">
      <div className="lx-rays" aria-hidden="true" />
      <h2 className="lx-title">
        {c.tournament.name} {year}
      </h2>
      <div className="lx-scroll">
        <div
          className="lx-grid"
          style={{ gridTemplateColumns: `repeat(${L.length},minmax(176px,1fr)) minmax(230px,1.2fr) repeat(${R.length},minmax(176px,1fr))` }}
        >
          {L.map((x, k) => (
            <div key={`hl${k}`} className="lx-head">
              {head(x.col)}
            </div>
          ))}
          <div className="lx-head">{finalPlan?.name || 'Grand Final'}</div>
          {R.map((x, k) => (
            <div key={`hr${k}`} className="lx-head">
              {head(x.col)}
            </div>
          ))}
          {L.map((x, k) => (
            <div key={`l${k}`} className="lx-col" data-side="L">
              <div className="lx-stack">{x.html}</div>
            </div>
          ))}
          <div className="lx-col lx-center" data-side="C">
            <div className="lx-stack">
              <div className="lx-champ" data-col="">
                <div className="lx-champ-t">{champ ? '¡Champion!' : 'Champion'}</div>
                <div className="lx-champ-n">{champ ? champ.team.name : 'To be decided'}</div>
                <div className="lx-cup">{TROPHY}</div>
                {champ ? (
                  <div className="lx-crest">
                    <Avatar name={champ.team.name} logoUrl={champ.team.logoUrl} size={64} />
                    <b>{champ.wins !== undefined ? `${champ.wins} wins` : `${champ.points} pts`}</b>
                  </div>
                ) : null}
              </div>
              {fAll ? (
                <div className="lx-final">
                  {fAll.slice(0, 4).map((r, k) => plate(r, 'L', fPlayed ? scoreText(r) : '–', k === 0 && !!champ))}
                  {fAll.length > 4 && fst ? (
                    <Link className="lx-more" href={`/leaderboard?stage=${stageNo(c, fst)}`}>
                      All {fAll.length} finalists →
                    </Link>
                  ) : null}
                </div>
              ) : (
                <div className="lx-final">
                  <div className="lx-plate L">
                    <span>{finalPlan?.entering ?? 12} finalists</span>
                    <i>–</i>
                  </div>
                </div>
              )}
            </div>
          </div>
          {R.map((x, k) => (
            <div key={`r${k}`} className="lx-col" data-side="R">
              <div className="lx-stack">{x.html}</div>
            </div>
          ))}
        </div>
        <svg className="vb-lines lx-lines" aria-hidden="true" />
      </div>
      <div className="lx-foot">
        <span>{organiser}</span>
        <span>★ = where the Wild Cards join · Scroll sideways to follow every round{me ? ' · your team glows gold' : ''}</span>
      </div>
    </div>
  );
}
