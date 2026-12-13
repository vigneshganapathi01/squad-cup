'use client';
import { createContext, useContext, type ReactNode } from 'react';
import type { TournamentInfo } from './types';
import { useTournament } from './use-tournament';

type Ctx = ReturnType<typeof useTournament>;
const TournamentCtx = createContext<Ctx>({ data: null, error: null, refresh: () => undefined });

/** Loads the public tournament once for the whole page (header, rail, hero and the page itself). */
export function TournamentProvider({ children }: { children: ReactNode }) {
  return <TournamentCtx.Provider value={useTournament()}>{children}</TournamentCtx.Provider>;
}

export const useT = (): Ctx => useContext(TournamentCtx);
export type { TournamentInfo };
