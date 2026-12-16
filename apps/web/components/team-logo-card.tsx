'use client';
import { useState } from 'react';
import { api, ApiError, mediaSrc } from '@/lib/api';
import { logoData } from '@/lib/upload';
import { LogoField } from './logo-field';

/** My Team → Team logo: change it until the admin approves; an approved team without one can still add it. */
export function TeamLogoCard({ logoUrl, onSaved }: { logoUrl: string | null; onSaved: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      await api('/team/me/logo', { method: 'PUT', json: { logo: logoData(picked) } });
      setPicked(null);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>Team logo</h3>
      <p className="small muted">{logoUrl ? 'You can change your logo until the admin approves your team.' : 'Your team has no logo yet. Please add one.'}</p>
      {error ? (
        <div className="errors" role="alert">
          {error}
        </div>
      ) : null}
      <LogoField value={picked ?? mediaSrc(logoUrl) ?? null} onPick={setPicked} disabled={busy} />
      {picked ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="btn small" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save logo'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
