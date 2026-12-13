'use client';
import type { ReactNode } from 'react';
import { useT } from '@/lib/tournament-context';
import type { TournamentInfo } from '@/lib/types';
import { usePublicTeams } from '@/lib/use-teams';
import { Hero } from './hero';

/** A public page: the tournament header, then the page body (demo: hero(key) + <div class="page-body">). */
export function PublicPage({ route, children }: { route: string; children: (t: TournamentInfo) => ReactNode }) {
  const { data: t, error, refresh } = useT();
  const teams = usePublicTeams(t?.slug);
  if (error)
    return (
      <div className="card glass" style={{ maxWidth: 520, margin: 'auto', textAlign: 'center' }}>
        <h1>Tournament not available</h1>
        <p className="muted">{error}</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <button className="btn" onClick={refresh}>
            Try again
          </button>
        </div>
      </div>
    );
  if (!t) return <p className="muted">Loading…</p>;
  return (
    <>
      <Hero t={t} route={route} teams={teams} />
      <div className="page-body">{children(t)}</div>
    </>
  );
}
