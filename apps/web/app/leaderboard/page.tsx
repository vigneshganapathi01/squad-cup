'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicPage } from '@/components/public-page';
import {
  Champion,
  NotYet,
  OverallTable,
  pickStage,
  PlayerBoard,
  RushNotice,
  StagePicker,
  StandingsTable,
  unitsOf,
  useCompetition,
} from '@/components/competition-views';
import type { TournamentInfo } from '@/lib/types';

function Body({ t }: { t: TournamentInfo }) {
  const q = useSearchParams();
  const { c, err } = useCompetition(t.slug);
  if (err) return <div className="errors">{err}</div>;
  if (!c) return <p className="muted">Loading…</p>;
  const st = pickStage(c, q.get('stage'));
  if (!st) return <NotYet what="Standings" />;
  const view = q.get('view') ?? 'groups';
  const si = c.stages.indexOf(st);
  const waiting = st.groups.reduce((a, g) => a + g.matches.filter((m) => m.resultStatus === 'SUBMITTED').length, 0);
  return (
    <>
      <div className="row between">
        <div>
          <h1>Leaderboard</h1>
          <p className="sub">
            {st.name}
            {st.kind === 'cs'
              ? ` · ClashSquad, best of ${st.bestOf ?? 1}: the pair winner goes through`
              : st.final
                ? unitsOf(st).length > 1
                  ? ' · every finalist ranked together'
                  : ''
                : ` · highlighted = qualifies (Top ${st.topN}${st.toNext && st.toNext > (st.topN ?? 0) * unitsOf(st).length ? ' + best next' : ''})`}
            {' · click a team for points per match'}
          </p>
        </div>
        <div className="seg">
          <Link href={`/leaderboard?stage=${si}&view=groups`} className={view === 'groups' ? 'on' : ''}>
            {unitsOf(st).length > 1 ? 'By group' : 'Teams'}
          </Link>
          {unitsOf(st).length > 1 ? (
            <Link href={`/leaderboard?stage=${si}&view=overall`} className={view === 'overall' ? 'on' : ''}>
              Overall
            </Link>
          ) : null}
          <Link href={`/leaderboard?stage=${si}&view=players`} className={view === 'players' ? 'on' : ''}>
            Players
          </Link>
        </div>
      </div>
      <StagePicker c={c} st={st} base="/leaderboard" />
      <Champion st={st} />
      <RushNotice st={st} />
      {waiting ? (
        <div className="notice" style={{ marginBottom: 12 }}>
          {waiting} match result{waiting > 1 ? 's are' : ' is'} being checked by the admin. {waiting > 1 ? 'They count' : 'It counts'} once approved.
        </div>
      ) : null}
      {view === 'players' ? (
        <PlayerBoard slug={t.slug} />
      ) : view === 'overall' ? (
        <OverallTable st={st} />
      ) : (
        <div className="grid">
          {unitsOf(st).map((g) => (
            <StandingsTable key={g.id} st={st} g={g} />
          ))}
        </div>
      )}
    </>
  );
}

export default function LeaderboardPage() {
  return (
    <PublicPage route="leaderboard">
      {(t) => (
        <Suspense>
          <Body t={t} />
        </Suspense>
      )}
    </PublicPage>
  );
}
