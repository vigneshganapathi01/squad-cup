'use client';
import Link from 'next/link';
import { scoreOf, when, type CGroup, type CMatch, type Competition, type CStage, type TeamRef } from '@/lib/competition';
import { fmtDate, fmtTime } from '@/lib/look';
import type { TournamentInfo } from '@/lib/types';
import { Ads } from './ads';
import { Booyah, Champion, finalRows, fxClass, gamesOf, MatchList, roomName, TeamName, unitsOf } from './competition-views';
import { SponsorStrip } from './sponsors';
import { StagePath } from './stage-path';

type Row = { st: CStage; g: CGroup; m: CMatch };
const LINKS = [
  ['/schedule', 'Matches', 'Full schedule and results'],
  ['/groups', 'Group Stage', 'Every group and its teams'],
  ['/leaderboard', 'Standings', 'Points table'],
  ['/bracket', 'Bracket', 'Road to the Grand Final'],
  ['/info', 'Rules', 'Points and match rules'],
];
function startsIn(iso: string | null) {
  if (!iso) return 'Time to be announced';
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (min <= 0) return 'Starting now';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return `Starts in ${d ? `${d} d ${h} h` : h ? `${h} h ${min % 60} min` : `${min} min`}`;
}
const More = ({ href, children }: { href: string; children: string }) => (
  <Link className="ov-more" href={href}>
    {children} →
  </Link>
);

/** The Overview once a stage is published (demo viewOverview): live and next matches, groups, top teams and players. */
export function OverviewLive({ t, c }: { t: TournamentInfo; c: Competition }) {
  const st = c.stages.find((s) => s.status === 'published') ?? c.stages[c.stages.length - 1];
  const si = c.stages.indexOf(st);
  const all: Row[] = c.stages
    .flatMap((x) => x.groups.flatMap((g) => g.matches.map((m) => ({ st: x, g, m }))))
    .sort((a, b) => a.st.order - b.st.order || (a.m.scheduledAt ?? '').localeCompare(b.m.scheduledAt ?? '') || a.m.no - b.m.no);
  const played = all.filter((x) => x.m.resultStatus === 'APPROVED');
  const live = all.filter((x) => x.m.status === 'LIVE' && x.m.resultStatus === 'NONE');
  const upcoming = all.filter((x) => x.st.status === 'published' && x.m.resultStatus === 'NONE' && (x.m.status === 'SCHEDULED' || x.m.status === 'CHECKIN'));
  const next = upcoming[0];
  const recent = played.slice(-6).reverse();
  const groups = unitsOf(st);
  const ranking = finalRows(st).slice(0, 10);

  const total = new Map<string, { team: TeamRef; kills: number; booyahs: number }>();
  for (const { m } of played)
    for (const r of m.results) {
      const x = total.get(r.teamId) ?? { team: r.team, kills: 0, booyahs: 0 };
      if (!r.noShow) {
        x.kills += r.kills;
        if (r.place === 1) x.booyahs++;
      }
      total.set(r.teamId, x);
    }
  const best = (k: 'kills' | 'booyahs') => [...total.values()].filter((x) => x[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 5);

  return (
    <>
      <Champion st={st} />
      {live.length ? (
        <>
          <div className="ov-head">
            <h2>
              <span className="dot-live" /> Live now
            </h2>
            <More href={`/schedule?stage=${c.stages.indexOf(live[0].st)}`}>All matches</More>
          </div>
          <MatchList rows={live.slice(0, 6)} empty="" />
        </>
      ) : null}
      <SponsorStrip list={t.sponsors} />
      <Ads slug={t.slug} />
      <div className="ov-head">
        <h2>Tournament path</h2>
        <More href="/bracket">Full bracket</More>
      </div>
      <StagePath t={t} />
      <div className="grid ov">
        <div>
          <div className="ov-head">
            <h2>{next ? 'Upcoming matches' : 'Latest results'}</h2>
            <More href={`/schedule?stage=${si}`}>All matches</More>
          </div>
          {next ? (
            <Link className="nx-strip" href={`/schedule?stage=${c.stages.indexOf(next.st)}`}>
              <div className="nx-tag">
                Next match
                <b>
                  {next.st.name} · {roomName(next.g)}
                </b>
              </div>
              <i className="nx-sep" />
              <div className="nx-time">{next.m.scheduledAt ? fmtTime(next.m.scheduledAt) : 'TBA'}</div>
              <div className="nx-when">
                <b>
                  {next.m.scheduledAt ? `${fmtDate(next.m.scheduledAt)} · ` : ''}
                  {next.st.kind === 'cs' ? 'Game' : 'Match'} {next.m.no}
                  {next.m.map ? ` · ${next.m.map}` : ''}
                </b>
                <span>{startsIn(next.m.scheduledAt)}</span>
              </div>
              <span className="nx-go">Match details →</span>
            </Link>
          ) : null}
          {next ? <MatchList rows={upcoming.slice(1, 7)} empty="" /> : <MatchList rows={recent} empty="All matches of this stage are played." />}

          <div className="ov-head">
            <h2>Groups · {st.name}</h2>
            <More href="/groups">Group Stage</More>
          </div>
          <div className="grid g2">
            {groups.slice(0, 8).map((g) => {
              const games = gamesOf(st, g).filter((m) => m.resultStatus !== 'SKIPPED');
              const done = games.filter((m) => m.resultStatus === 'APPROVED').length;
              const first = games.find((m) => m.resultStatus !== 'APPROVED');
              const lead = g.standings[0];
              return (
                <Link key={g.id} className="ov-group" href={`/leaderboard?stage=${si}`}>
                  <div className="row between">
                    <b>{g.name}</b>
                    <span className="small muted">
                      {done}/{games.length} played
                    </span>
                  </div>
                  <div className="bar">
                    <i style={{ width: `${games.length ? (done / games.length) * 100 : 0}%` }} />
                  </div>
                  <div className="small">
                    {lead && done ? (
                      <>
                        Leader: <TeamName t={lead.team} /> <b>{scoreOf(lead)}{lead.wins === undefined ? ' pts' : ''}</b>
                      </>
                    ) : (
                      <span className="muted">{first ? `Starts ${when(first.scheduledAt)}` : 'Not started'}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
          {groups.length > 8 ? (
            <p className="small muted" style={{ marginTop: 8 }}>
              +{groups.length - 8} more in <More href="/groups">Group Stage</More>
            </p>
          ) : null}

          {played.some((x) => x.st === st) ? (
            <>
              <div className="ov-head">
                <h2>Top teams · {st.name}</h2>
                <More href="/leaderboard">Full standings</More>
              </div>
              <div className="card lb">
                <div className="tw">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Team</th>
                        <th>
                          <Booyah />
                        </th>
                        <th>Kills</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranking.map((r, i) => (
                        <tr key={r.teamId} className={fxClass(r.team.name).trim()}>
                          <td className="rk">{i + 1}</td>
                          <td>
                            <TeamName t={r.team} />
                          </td>
                          <td>{r.booyahs}</td>
                          <td>{r.kills}</td>
                          <td className="pts">
                            <b>{scoreOf(r)}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>
        <div>
          <h2>Quick links</h2>
          <div className="card ov-links">
            {LINKS.map(([href, label, note]) => (
              <Link key={href} href={href}>
                <b>{label}</b>
                <span className="small muted">{note}</span>
                <i aria-hidden="true">→</i>
              </Link>
            ))}
          </div>
          <h2>Top performers</h2>
          <div className="grid">
            {(
              [
                ['Most kills', 'kills', 'kills'],
                ['Most Booyahs', 'booyahs', '🏆'],
              ] as const
            ).map(([title, k, unit]) => (
              <div key={k} className="card">
                <h3>{title}</h3>
                {best(k).length ? (
                  best(k).map((x, i) => (
                    <div key={x.team.id} className="prow">
                      <span className={`rk${i ? '' : ' lead'}`}>{i + 1}</span>
                      <TeamName t={x.team} />
                      <b>
                        {x[k]} <span className="muted small">{unit}</span>
                      </b>
                    </div>
                  ))
                ) : (
                  <p className="muted small">After the first results.</p>
                )}
              </div>
            ))}
          </div>
          <div className="card glass prize-card" style={{ marginTop: 14 }}>
            <div className="eyebrow">Prize pool</div>
            <div className="prize">{t.prizePool || 'Free entry'}</div>
            <Link className="small" href="/info">
              Rules &amp; points →
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
