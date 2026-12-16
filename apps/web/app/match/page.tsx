'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicPage } from '@/components/public-page';
import { MatchResultTable, roomName, useCompetition } from '@/components/competition-views';
import { Avatar, fmtDate, fmtTime } from '@/lib/look';
import type { TournamentInfo } from '@/lib/types';

function Body({ t }: { t: TournamentInfo }) {
  const id = useSearchParams().get('id');
  const { c, err } = useCompetition(t.slug);
  if (err) return <div className="errors">{err}</div>;
  if (!c) return <p className="muted">Loading…</p>;
  const hit = c.stages.flatMap((st) => st.groups.flatMap((g) => g.matches.map((m) => ({ st, g, m })))).find((x) => x.m.id === id);
  if (!hit) return <p className="muted">Match not found.</p>;
  const { st, g, m } = hit;
  const kills = m.results.reduce((a, r) => a + (r.noShow ? 0 : r.kills), 0);
  const top = m.results.flatMap((r) => r.players.map((p) => ({ ...p, team: r.team.name }))).sort((a, b) => b.kills - a.kills)[0];
  const podium = m.resultStatus === 'APPROVED' && st.kind !== 'cs' ? m.results.filter((r) => !r.noShow && r.place && r.place <= 3).sort((a, b) => a.place! - b.place!) : [];
  return (
    <>
      <Link className="small" href={`/schedule?stage=${c.stages.indexOf(st)}&show=finished`}>
        ← Matches
      </Link>
      <section className="mh">
        <div className="mh-strip">
          <h1>
            <span className="mh-where">
              {st.name} · {roomName(g)}
            </span>{' '}
            <span className="mh-no">
              {st.kind === 'cs' ? 'Game' : 'Match'} {m.no}
            </span>
          </h1>
          <p className="sub">
            {m.scheduledAt ? (
              <>
                <b className="mh-time">{fmtTime(m.scheduledAt)}</b> <span className="mh-date">{fmtDate(m.scheduledAt)}</span>
              </>
            ) : (
              'Time TBA'
            )}
          </p>
          <div className="mh-tags">
            <span className="mh-map">{st.kind === 'cs' ? 'ClashSquad' : (m.map ?? 'Map TBA')}</span>
          </div>
        </div>
        {podium.length ? (
          <ol className="mh-pod">
            {podium.map((r) => (
              <li key={r.teamId} className={`p${r.place}`}>
                <span className="mh-place">{r.place === 1 ? 'Booyah' : r.place === 2 ? '2nd' : '3rd'}</span>
                <span className="mh-logo">
                  <Avatar name={r.team.name} logoUrl={r.team.logoUrl} size={56} />
                </span>
                <b className="mh-team">{r.team.name}</b>
                <span className="mh-stats">
                  <span>
                    <b>{r.kills}</b>Kills
                  </span>
                  <span>
                    <b>{r.points - r.kills}</b>Pos pts
                  </span>
                  <span>
                    <b>{r.points}</b>Total
                  </span>
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </section>
      {m.resultStatus !== 'APPROVED' ? (
        <p className="muted">{m.cancelReason ? `This match is cancelled. Reason: ${m.cancelReason}.` : 'The result is not published yet.'}</p>
      ) : (
        <>
          <div className="grid g4" style={{ marginBottom: 12 }}>
            <div className="card">
              <span className="muted small">{st.kind === 'cs' ? 'Winner' : 'Booyah'}</span>
              <b>{m.results.find((r) => (st.kind === 'cs' ? r.rounds === 4 : r.place === 1))?.team.name ?? '—'}</b>
            </div>
            <div className="card">
              <span className="muted small">Teams</span>
              <b>{m.results.filter((r) => !r.noShow).length}</b>
            </div>
            <div className="card">
              <span className="muted small">Total elims</span>
              <b>{kills}</b>
            </div>
            <div className="card">
              <span className="muted small">Top fragger</span>
              <b>{top ? `${top.name} (${top.kills})` : '—'}</b>
            </div>
          </div>
          <div className="card lb">
            <MatchResultTable m={m} />
          </div>
        </>
      )}
    </>
  );
}

export default function MatchPage() {
  return (
    <PublicPage route="schedule">
      {(t) => (
        <Suspense>
          <Body t={t} />
        </Suspense>
      )}
    </PublicPage>
  );
}
