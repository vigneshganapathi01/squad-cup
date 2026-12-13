'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import type { PublicTeam } from './types';

/** Public slot teams of a tournament (for the team emblems in the header). */
export function usePublicTeams(slug: string | undefined) {
  const [teams, setTeams] = useState<PublicTeam[] | null>(null);
  useEffect(() => {
    if (!slug) return;
    api<PublicTeam[]>(`/tournaments/${encodeURIComponent(slug)}/teams`).then(setTeams, () => setTeams([]));
  }, [slug]);
  return teams;
}
