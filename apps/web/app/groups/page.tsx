'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicPage } from '@/components/public-page';
import { GroupCards, NotYet, pickStage, StagePicker, useCompetition } from '@/components/competition-views';
import type { TournamentInfo } from '@/lib/types';

function Body({ t }: { t: TournamentInfo }) {
  const q = useSearchParams();
  const { c, err } = useCompetition(t.slug);
  if (err) return <div className="errors">{err}</div>;
  if (!c) return <p className="muted">Loading…</p>;
  const st = pickStage(c, q.get('stage'));
  if (!st) return <NotYet what="Groups" />;
  return (
    <>
      <div className="ov-head">
        <h2>Groups</h2>
        <span className="muted small">
          {st.name} · {st.groups.filter((g) => g.kind !== 'lobby').reduce((a, g) => a + g.teams.length, 0)} teams
        </span>
      </div>
      <StagePicker c={c} st={st} base="/groups" />
      <GroupCards st={st} />
    </>
  );
}

export default function GroupsPage() {
  return (
    <PublicPage route="groups">
      {(t) => (
        <Suspense>
          <Body t={t} />
        </Suspense>
      )}
    </PublicPage>
  );
}
