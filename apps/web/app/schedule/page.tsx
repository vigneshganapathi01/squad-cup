'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicPage } from '@/components/public-page';
import { MatchList, NotYet, pickStage, StagePicker, useCompetition } from '@/components/competition-views';
import type { TournamentInfo } from '@/lib/types';

function Body({ t }: { t: TournamentInfo }) {
  const q = useSearchParams();
  const { c, err } = useCompetition(t.slug);
  if (err) return <div className="errors">{err}</div>;
  if (!c) return <p className="muted">Loading…</p>;
  const st = pickStage(c, q.get('stage'));
  if (!st) return <NotYet what="Matches" />;
  const show = q.get('show') ?? 'upcoming';
  const all = st.groups
    .flatMap((g) => g.matches.map((m) => ({ st, g, m })))
    .sort((a, b) => (a.m.scheduledAt ?? '').localeCompare(b.m.scheduledAt ?? '') || Number(a.g.label) - Number(b.g.label));
  const fin = all.filter((x) => x.m.resultStatus === 'APPROVED' || (x.m.resultStatus === 'SKIPPED' && (!x.m.cancelReason || st.status === 'done')));
  const up = all.filter((x) => !fin.includes(x));
  const list = show === 'finished' ? fin.slice().reverse() : show === 'all' ? all : up;
  const si = c.stages.indexOf(st);
  return (
    <>
      <div className="sch-head">
        <div>
          <div className="crumb">
            Matches / <b>{st.name}</b>
          </div>
          <h1>{show === 'finished' ? 'Finished' : show === 'all' ? 'All' : 'Upcoming'} matches</h1>
        </div>
        <div className="seg2">
          {(
            [
              ['upcoming', 'Upcoming', up.length],
              ['finished', 'Finished', fin.length],
              ['all', 'All', all.length],
            ] as const
          ).map(([k, l, n]) => (
            <Link key={k} href={`/schedule?stage=${si}&show=${k}`} className={show === k ? 'on' : ''}>
              {l} · {n}
            </Link>
          ))}
        </div>
      </div>
      <StagePicker c={c} st={st} base="/schedule" />
      <MatchList rows={list} empty={show === 'upcoming' ? 'All matches of this stage are played. See Finished.' : 'No finished matches yet.'} />
    </>
  );
}

export default function SchedulePage() {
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
