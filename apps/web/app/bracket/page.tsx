'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicPage } from '@/components/public-page';
import { BracketView } from '@/components/bracket-views';
import { useCompetition } from '@/components/competition-views';
import type { TournamentInfo } from '@/lib/types';

// The demo site's Bracket page: Summary, Road map, Poster, Wild Card entry and one tab per stage.
function Body({ t }: { t: TournamentInfo }) {
  const q = useSearchParams();
  const { c, err } = useCompetition(t.slug);
  if (err) return <div className="errors">{err}</div>;
  if (!c) return <p className="muted">Loading…</p>;
  return <BracketView c={c} phase={q.get('phase') ?? 'summary'} organiser={t.organiser} />;
}

export default function BracketPage() {
  return (
    <PublicPage route="bracket">
      {(t) => (
        <Suspense>
          <Body t={t} />
        </Suspense>
      )}
    </PublicPage>
  );
}
