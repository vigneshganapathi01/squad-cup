'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { api, mediaSrc } from '@/lib/api';
import { RESULT_LABEL, scoreOf, statusText, when, type CGroup, type CMatch, type Competition, type CStage } from '@/lib/competition';
import { fmtDate } from '@/lib/look';
import type { AdminView } from './admin-nav';
import type { StaffTournament } from './admin-settings';
import { finalRows, gamesOf, MatchResultTable, roomName, unitsOf } from './competition-views';
import { MatchShots } from './private-shot';

/** Numbers of GET /admin/tournaments/:id/overview (also the sidebar badges). */
export interface AdminCounts {
  pending: number;
  approved: number;
  waitlist: number;
  rejected: number;
  wildCards: number;
  results: number;
  complaints: number;
  subs: number;
  waFailed: number;
  waQueued: number;
}
type Item = { st: CStage; g: CGroup; m: CMatch };
const over = (m: CMatch) => m.resultStatus === 'APPROVED' || m.resultStatus === 'SKIPPED';
const s = (n: number) => (n === 1 ? '' : 's');

/** Any published match with every team and player (demo dashResults). Opens on the newest result that has players. */
function DashResults({ c, go }: { c: Competition; go: (v: AdminView) => void }) {
  const [pick, setPick] = useState('');
  const all: Item[] = c.stages
    .flatMap((st) => st.groups.flatMap((g) => g.matches.filter((m) => m.resultStatus === 'APPROVED').map((m) => ({ st, g, m }))))
    .sort((a, b) => b.st.order - a.st.order || (b.m.scheduledAt ?? '').localeCompare(a.m.scheduledAt ?? ''));
  const upload = (
    <button type="button" className="btn small" onClick={() => go('ocr')}>
      Upload screenshots
    </button>
  );
  if (!all.length)
    return (
      <div className="card dash-results">
        <div className="row between">
          <h3>Match results</h3>
          {upload}
        </div>
        <p className="muted small">No published results yet.</p>
      </div>
    );
  const { st, g, m } = all.find((x) => x.m.id === pick) ?? all.find((x) => x.m.results.some((r) => r.players.length)) ?? all[0];
  const win = m.results.find((r) => (st.kind === 'cs' ? r.rounds === 4 : r.place === 1));
  const top = m.results.flatMap((r) => r.players).sort((a, b) => b.kills - a.kills)[0];
  return (
    <div className="card dash-results">
      <div className="row between">
        <h3>Match results</h3>
        <div className="row">
          <select aria-label="Match" value={m.id} onChange={(e) => setPick(e.target.value)}>
            {all.slice(0, 300).map((x) => (
              <option key={x.m.id} value={x.m.id}>
                {x.st.name} · {roomName(x.g)} · {x.st.kind === 'cs' ? 'Game' : 'Match'} {x.m.no}
                {x.m.results.some((r) => r.source === 'ocr') ? ' · screenshots' : ''}
              </option>
            ))}
          </select>
          {upload}
        </div>
      </div>
      <div className="kgrid mini">
        <div className="kcard">
          <span>{st.kind === 'cs' ? 'Winner' : 'Booyah'}</span>
          <b className="sm">{win?.team.name ?? '—'}</b>
        </div>
        <div className="kcard">
          <span>Teams</span>
          <b>
            {m.results.filter((r) => !r.noShow).length}
            <small>/{m.results.length}</small>
          </b>
        </div>
        <div className="kcard">
          <span>Total elims</span>
          <b>{m.results.reduce((a, r) => a + (r.noShow ? 0 : r.kills), 0)}</b>
        </div>
        <div className="kcard">
          <span>Top fragger</span>
          <b className="sm">{top ? `${top.name} · ${top.kills}` : '—'}</b>
        </div>
      </div>
      <MatchResultTable m={m} staff />
      <MatchShots key={m.id} matchId={m.id} shots={m.shots ?? []} />
      <div className="row between small muted" style={{ marginTop: 8 }}>
        <span>
          {m.map} · {when(m.scheduledAt)}
        </span>
        <Link href={`/match?id=${m.id}`}>Public match page →</Link>
      </div>
    </div>
  );
}

/** Admin → Dashboard (demo viewAdmin + dashAnalytics). */
export function AdminDashboard({ t, n, go }: { t: StaffTournament; n: AdminCounts | null; go: (v: AdminView) => void }) {
  const [c, setC] = useState<Competition | null>(null);
  const [log, setLog] = useState<Array<{ at: string; action: string; summary: string }> | null>(null);
  useEffect(() => {
    api<Competition>(`/admin/tournaments/${t.id}/competition`).then(setC, () => undefined);
    api<Array<{ at: string; action: string; summary: string }>>('/admin/log?limit=7').then(setLog, () => undefined);
  }, [t.id]);
  if (!n || !c) return <p className="muted">Loading…</p>;

  // The stage in play, else the last one made (demo curStage).
  const st = c.stages.find((x) => x.status !== 'done') ?? c.stages[c.stages.length - 1] ?? null;
  const on = st && st.status !== 'draft' ? st : null;
  const ms: Item[] = on ? on.groups.flatMap((g) => g.matches.filter((m) => m.resultStatus !== 'SKIPPED').map((m) => ({ st: on, g, m }))) : [];
  const done = ms.filter((x) => x.m.resultStatus === 'APPROVED');
  const pct = ms.length ? Math.round((done.length / ms.length) * 100) : 0;
  const used = n.pending + n.approved;
  const To = ({ v, children }: { v: AdminView; children: ReactNode }) => (
    <a href={`#${v}`} onClick={(e) => (e.preventDefault(), go(v))}>
      {children}
    </a>
  );

  const alerts: Array<[kind: 'warn' | 'bad' | 'acc', text: string, v: AdminView, button: string]> = [];
  if (n.pending) alerts.push(['warn', `${n.pending} team${s(n.pending)} waiting for approval`, 'teams', 'Review']);
  if (n.results) alerts.push(['warn', `${n.results} result${s(n.results)} to check`, 'results', 'Approve']);
  if (n.subs) alerts.push(['warn', `${n.subs} substitute request${s(n.subs)} to answer`, 'teams', 'Review']);
  if (n.complaints) alerts.push(['bad', `${n.complaints} open complaint${s(n.complaints)}`, 'complaints', 'Answer']);
  if (n.waFailed) alerts.push(['bad', `${n.waFailed} WhatsApp message${s(n.waFailed)} failed`, 'whatsapp', 'Follow up']);
  if (n.waQueued) alerts.push(['acc', `${n.waQueued} captain message${s(n.waQueued)} ready to send`, 'whatsapp', 'Send']);
  const noRoom = ms.filter((x) => x.m.status === 'CHECKIN' && !x.m.room).length;
  if (noRoom) alerts.push(['warn', `${noRoom} match${noRoom === 1 ? '' : 'es'} in check-in without room details`, 'room', 'Open']);

  const bars: Array<[string, number, string]> = [
    ['Approved', n.approved, 'ok'],
    ['Pending', n.pending, 'warn'],
    ['Waitlist', n.waitlist, 'acc'],
    ['Rejected', n.rejected, 'bad'],
  ];
  const barMax = Math.max(1, ...bars.map((b) => b[1]));
  const timeline = ms
    .filter((x) => !over(x.m))
    .sort(
      (a, b) =>
        Number(b.m.status === 'LIVE' || b.m.status === 'CHECKIN') - Number(a.m.status === 'LIVE' || a.m.status === 'CHECKIN') ||
        (a.m.scheduledAt ?? '').localeCompare(b.m.scheduledAt ?? ''),
    )
    .slice(0, 7);
  const hour = new Date().getHours();

  const next = !st ? (
    n.pending ? (
      <>
        Approve pending teams in <To v="teams">Teams</To>, then generate Stage 1 in <To v="stages">Stages &amp; groups</To>.
      </>
    ) : !used ? (
      <>
        Wait for registrations{t.regOpen ? '' : <>: open them in <To v="settings">Settings</To></>}.
      </>
    ) : (
      <>
        {n.approved} of {t.capacity} slots are approved. When they are full, generate Stage 1 in <To v="stages">Stages &amp; groups</To>.
      </>
    )
  ) : st.status === 'draft' ? (
    <>
      Check the {st.name} groups, then publish in <To v="stages">Stages &amp; groups</To>.
    </>
  ) : st.status === 'published' && done.length < ms.length ? (
    <>
      Run the {st.name} matches in the <To v="room">Room panel</To>, then approve the results.
    </>
  ) : st.status === 'published' ? (
    <>
      All {st.name} results are approved. {st.final ? 'Finish the tournament' : 'Approve the qualifiers'} in <To v="stages">Stages &amp; groups</To>.
    </>
  ) : st.final ? (
    <>
      Tournament finished 🏆 See the <Link href="/leaderboard">standings</Link>.
    </>
  ) : (
    <>
      Generate the next stage in <To v="stages">Stages &amp; groups</To>.
    </>
  );

  // Top teams and kills per match of the current stage.
  const top = on && done.length ? finalRows(on).slice(0, 6) : [];
  const val = (r: (typeof top)[number]) => r.wins ?? r.points;
  const topMax = Math.max(1, ...top.map(val));
  const byTime = done.slice().sort((a, b) => (a.m.scheduledAt ?? '').localeCompare(b.m.scheduledAt ?? ''));
  const kills = byTime.map((x) => x.m.results.reduce((a, r) => a + (r.noShow ? 0 : r.kills), 0));
  const killMax = Math.max(1, ...kills);
  const noShows = done.reduce((a, x) => a + x.m.results.filter((r) => r.noShow).length, 0);

  return (
    <>
      <div className={`dash-head${t.bannerUrl ? ' has-pic' : ''}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {t.bannerUrl ? <img className="dash-pic" src={mediaSrc(t.bannerUrl)} alt="" /> : null}
        <div>
          <div className="eyebrow">{hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}</div>
          <h1>Dashboard</h1>
          <p className="sub">
            {t.name} · {st ? `${st.name} · ${st.status}` : `Registration ${t.regOpen ? 'open' : 'closed'}`}
          </p>
        </div>
        <div className="row">
          <Link className="btn ghost" href="/">
            Public site
          </Link>
          <button type="button" className="btn" onClick={() => go(st?.status === 'published' ? 'room' : 'stages')}>
            {st?.status === 'published' ? 'Room panel' : 'Stages & groups'}
          </button>
        </div>
      </div>
      <div className="kgrid">
        <div className="kcard">
          <span>Slots filled</span>
          <b>
            {used}
            <small>/{t.capacity}</small>
          </b>
          <div className="bar">
            <i style={{ width: `${t.capacity ? Math.min(100, (used / t.capacity) * 100) : 0}%` }} />
          </div>
        </div>
        <div className="kcard">
          <span>Approved teams</span>
          <b>{n.approved + n.wildCards}</b>
          <em>
            {n.wildCards} Wild Card{s(n.wildCards)}
          </em>
        </div>
        <div className="kcard">
          <span>{st ? `${st.name} progress` : 'Current stage'}</span>
          <b>{st ? <>{pct}<small>%</small></> : '—'}</b>
          {st ? (
            <div className="bar">
              <i style={{ width: `${pct}%` }} />
            </div>
          ) : (
            <em>Not started</em>
          )}
        </div>
        <div className="kcard">
          <span>Needs attention</span>
          <b>{n.pending + n.results + n.subs + n.complaints + n.waFailed}</b>
          <em>approvals, results, complaints</em>
        </div>
      </div>
      <div className="dgrid">
        <div className="card">
          <h3>Next step</h3>
          <div className="nextstep">{next}</div>
          <h3 style={{ marginTop: 18 }}>Needs attention</h3>
          {alerts.length ? (
            alerts.map(([k, label, v, b]) => (
              <a key={label} className={`alert a-${k}`} href={`#${v}`} onClick={(e) => (e.preventDefault(), go(v))}>
                <i />
                <span>{label}</span>
                <b>{b} →</b>
              </a>
            ))
          ) : (
            <p className="muted small">All clear. Nothing waiting.</p>
          )}
        </div>
        <div className="card">
          <h3>Registrations</h3>
          {bars.map(([l, v, k]) => (
            <div key={l} className="hbar">
              <span>{l}</span>
              <div>
                <i className={`h-${k}`} style={{ width: `${(v / barMax) * 100}%` }} />
              </div>
              <b>{v}</b>
            </div>
          ))}
          <div className="row between small muted" style={{ marginTop: 10 }}>
            <span>
              Form {t.regOpen ? 'open' : 'closed'}
              {t.regClosesAt ? ` · closes ${fmtDate(t.regClosesAt)}` : ''}
            </span>
            <To v="teams">All teams →</To>
          </div>
        </div>
        <div className="card">
          <div className="row between">
            <h3>Match timeline</h3>
            {ms.length ? (
              <span className="small muted">
                {done.length}/{ms.length} approved
              </span>
            ) : null}
          </div>
          {timeline.length ? (
            timeline.map(({ g, m, st: x }) => (
              <a key={m.id} className="tl" href="#room" onClick={(e) => (e.preventDefault(), go('room'))}>
                <span className="tl-t">{when(m.scheduledAt)}</span>
                <span className="tl-n">
                  {roomName(g)} · {x.kind === 'cs' ? 'Game' : 'Match'} {m.no} <span className="muted small">{m.map}</span>
                </span>
                <span className={`badge ${m.status === 'LIVE' ? 'b-bad b-live' : 'b-warn'}`}>
                  {m.resultStatus === 'NONE' ? statusText(m) : RESULT_LABEL[m.resultStatus]}
                </span>
              </a>
            ))
          ) : (
            <p className="muted small">{on ? 'All matches have results.' : 'Matches appear here after a stage is published.'}</p>
          )}
        </div>
        <div className="card">
          <h3>Stage groups</h3>
          {on ? (
            <>
              <div className="gprog">
                {unitsOf(on).map((g) => {
                  const games = gamesOf(on, g).filter((m) => m.resultStatus !== 'SKIPPED');
                  const d = games.filter((m) => m.resultStatus === 'APPROVED').length;
                  return (
                    <div key={g.id} title={`${g.name}: ${d}/${games.length}`}>
                      <span>{g.name.replace(/^(Group|Pair)\s+/i, '').slice(0, 3)}</span>
                      <i style={{ height: `${games.length ? (d / games.length) * 100 : 0}%` }} />
                    </div>
                  );
                })}
              </div>
              <p className="small muted">Each bar = matches with approved results in that group.</p>
            </>
          ) : (
            <p className="muted small">No published stage yet.</p>
          )}
        </div>
      </div>
      {c.stages.some((x) => x.status !== 'draft') ? <DashResults c={c} go={go} /> : null}
      {on && top.length ? (
        <div className="an-grid">
          <div className="card">
            <div className="row between">
              <h3>Top teams · {on.name}</h3>
              <Link className="small" href="/leaderboard">
                Standings →
              </Link>
            </div>
            <div className="an-bars">
              {top.map((r) => (
                <div key={r.teamId} className="an-bar" title={`${r.team.name}: ${scoreOf(r)}`}>
                  <b>{val(r)}</b>
                  <i style={{ height: Math.max(4, (val(r) / topMax) * 150) }} />
                  <span>{r.team.name}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="row between">
              <h3>Kills per match</h3>
              <span className="small muted">{done.length} results</span>
            </div>
            <div className="an-spark">
              {kills.map((k, i) => (
                <i key={byTime[i].m.id} style={{ height: `${Math.max(3, (k / killMax) * 100)}%` }} title={`${roomName(byTime[i].g)} · Match ${byTime[i].m.no}: ${k} kills`} />
              ))}
            </div>
            <div className="an-kv">
              <div>
                <b>{(kills.reduce((a, b) => a + b, 0) / kills.length).toFixed(1)}</b>
                <span>Avg kills</span>
              </div>
              <div>
                <b>{Math.max(...kills)}</b>
                <span>Best match</span>
              </div>
              <div>
                <b>{noShows}</b>
                <span>No-shows</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <div className="dgrid two">
        <div className="card">
          <div className="row between">
            <h3>Stage plan</h3>
            <To v="settings">Change →</To>
          </div>
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Teams</th>
                  <th>Groups</th>
                  <th>Go through</th>
                </tr>
              </thead>
              <tbody>
                {c.plan.map((p) => (
                  <tr key={p.key ?? p.index}>
                    <td>{p.name}</td>
                    <td>
                      {p.entering}
                      {p.wcJoin ? <span className="muted small"> ({p.wcJoin} Wild Cards)</span> : null}
                    </td>
                    <td>{p.units ?? p.sizes.length}</td>
                    <td>{p.final ? '🏆' : p.advancing}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="row between">
            <h3>Recent activity</h3>
            <To v="log">All →</To>
          </div>
          {log?.length ? (
            log.map((l, i) => (
              <div key={i} className="act">
                <span className="muted small">{new Date(l.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</span>
                <span>
                  <b>{l.action.replace(/[._]/g, ' ')}</b> <span className="muted">{l.summary}</span>
                </span>
              </div>
            ))
          ) : (
            <p className="muted small">No activity yet.</p>
          )}
        </div>
      </div>
    </>
  );
}
