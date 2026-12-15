'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError, takeFragmentToken } from '@/lib/api';

const MIN = 10;

/** One-time link from email: /set-password#token=… (first password or reset, for teams and staff). Demo look: viewNewPassword. */
export default function SetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<'team' | 'staff' | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t = takeFragmentToken();
    if (t) setToken(t);
    else setMissing(true);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const pw = String(f.get('pw') ?? ''),
      pw2 = String(f.get('pw2') ?? '');
    if (pw.length < MIN) return setError(`Password must be at least ${MIN} characters`);
    if (pw !== pw2) return setError('The two passwords are different');
    setBusy(true);
    setError('');
    try {
      const r = await api<{ kind: 'team' | 'staff' }>('/auth/set-password', { method: 'POST', json: { token, password: pw } });
      setDone(r.kind);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (missing)
    return (
      <div className="card glass" style={{ maxWidth: 520, margin: 'auto', textAlign: 'center' }}>
        <h1>Link not complete</h1>
        <p className="muted">Open the full link from your email. If it has expired, ask for a new one under &quot;Forgot password?&quot; on the login page.</p>
      </div>
    );
  if (done)
    return (
      <div className="card glass" style={{ maxWidth: 440, margin: 'auto' }}>
        <h1>Password saved</h1>
        <p className="sub">You can log in now.</p>
        <Link className="btn" href={done === 'staff' ? '/staff/login' : '/login'}>
          Log in
        </Link>
      </div>
    );

  return (
    <div className="card glass" style={{ maxWidth: 440, margin: 'auto' }}>
      <h1>Set your password</h1>
      <p className="sub">Choose the password for your login. After saving, every other device is signed out.</p>
      {error ? <div className="errors">{error}</div> : null}
      <form onSubmit={submit} autoComplete="off">
        <label>New password</label>
        <input name="pw" type="password" minLength={MIN} maxLength={128} required autoComplete="new-password" />
        <label>Type it again</label>
        <input name="pw2" type="password" minLength={MIN} maxLength={128} required autoComplete="new-password" />
        <p className="small muted">At least {MIN} characters.</p>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" disabled={busy || !token}>
            {busy ? 'Saving…' : 'Save password'}
          </button>
        </div>
      </form>
    </div>
  );
}
