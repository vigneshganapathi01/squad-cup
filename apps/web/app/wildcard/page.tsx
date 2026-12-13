'use client';
import { useEffect, useRef, useState } from 'react';
import { Registered } from '@/components/registered';
import { TeamForm } from '@/components/team-form';
import { api, ApiError, takeFragmentToken } from '@/lib/api';
import type { RegisterResult } from '@/lib/types';

type Info = { ok: boolean; status: string; tournament?: { name: string; slug: string } };

const WHY: Record<string, string> = {
  invalid: 'This invite link is not valid. Ask the organiser for a new one.',
  used: 'This invite has already been used to register a team.',
  revoked: 'This invite was cancelled by the organiser.',
  closed: 'Wild Card entries are closed.',
};

/** Private Wild Card invite: /wildcard#token=… (demo app.js viewWcInvite). */
export default function WildcardPage() {
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<RegisterResult | null>(null);
  const started = useRef(false); // the token is removed from the address bar, so read it only once

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t = takeFragmentToken();
    if (!t) return setInfo({ ok: false, status: 'invalid' });
    setToken(t);
    api<Info>('/wildcard-invites/check', { method: 'POST', json: { token: t } })
      .then(setInfo)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not check the invite.'));
  }, []);

  if (error) return <div className="errors">{error}</div>;
  if (!info) return <p className="muted">Checking your invite…</p>;
  if (done) return <Registered r={done} tournamentName={info.tournament?.name ?? ''} />;
  if (!info.ok)
    return (
      <div className="card glass" style={{ maxWidth: 520, margin: 'auto', textAlign: 'center' }}>
        <h1>Invite not available</h1>
        <p className="muted">{WHY[info.status] ?? WHY.invalid}</p>
      </div>
    );

  return (
    <div className="card glass" style={{ maxWidth: 680, margin: 'auto' }}>
      <div className="eyebrow">★ Wild Card invitation</div>
      <h1 style={{ margin: '6px 0' }}>{info.tournament?.name}</h1>
      <p className="sub">
        You&apos;ve been invited as a Wild Card team. Fill in your squad below. Your team joins a later stage directly and stays private until the
        organiser places it.
      </p>
      <TeamForm
        submitLabel="Submit Wild Card entry"
        loginLink={false}
        onSubmit={async (team) => setDone(await api<RegisterResult>('/wildcard-invites/register', { method: 'POST', json: { token, team } }))}
      />
    </div>
  );
}
