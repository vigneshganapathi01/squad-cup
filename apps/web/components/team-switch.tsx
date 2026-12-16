'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError, refreshSession } from '@/lib/api';
import { StatusBadge } from '@/lib/look';
import { useT } from '@/lib/tournament-context';
import type { TeamStatus } from '@/lib/types';

const MAX_TEAMS = 5;

/** My Team for a manager: one login, all their teams. Opening another team starts a session for that team. */
export function TeamSwitch({ current, teams, manager }: { current: string; teams: Array<{ id: string; code: string; name: string; status: TeamStatus }>; manager: { name: string; code: string } }) {
  const { data: t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open(teamId: string) {
    setBusy(true);
    setError(null);
    try {
      await refreshSession(); // /auth calls do not renew an old login by themselves
      await api('/auth/team/switch', { method: 'POST', json: { teamId } });
      window.location.reload(); // every card on the page belongs to one team
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="card team-switch">
      <div className="row between">
        <h3>Teams you manage</h3>
        <span className="small muted">
          {manager.name} · Manager ID {manager.code} · {teams.length} of {MAX_TEAMS} teams
        </span>
      </div>
      {error ? (
        <div className="errors" role="alert">
          {error}
        </div>
      ) : null}
      <div className="row">
        {teams.map((x) => (
          <button
            key={x.id}
            type="button"
            className={`btn small${x.id === current ? '' : ' ghost'}`}
            aria-current={x.id === current ? 'true' : undefined}
            disabled={busy}
            onClick={() => (x.id === current ? undefined : void open(x.id))}
          >
            {x.name} · {x.code} <StatusBadge status={x.status} />
          </button>
        ))}
        {t?.regOpen && teams.length < MAX_TEAMS ? (
          <Link className="btn small ghost" href="/register">
            + Register another team
          </Link>
        ) : null}
      </div>
    </div>
  );
}
