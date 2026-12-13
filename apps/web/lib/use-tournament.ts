'use client';
import { useEffect, useState } from 'react';
import { api, ApiError, TOURNAMENT_SLUG } from './api';
import type { TournamentInfo } from './types';

export function useTournament(slug = TOURNAMENT_SLUG) {
  const [data, setData] = useState<TournamentInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    setError(null);
    api<TournamentInfo>(`/tournaments/${encodeURIComponent(slug)}`)
      .then((t) => live && setData(t))
      .catch((e: unknown) => live && setError(e instanceof ApiError ? e.message : 'Could not load the tournament.'));
    return () => {
      live = false;
    };
  }, [slug, reload]);

  return { data, error, refresh: () => setReload((n) => n + 1) };
}
