'use client';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { api, ApiError, setAccessToken } from '@/lib/api';
import { markTeamDevice } from '@/lib/team-flag';

/** Login cards of the demo: "My Team" (app.js viewMyTeamLogin) and "Staff login" (viewStaff). */
export function LoginForm({ kind }: { kind: 'team' | 'staff' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetMsg, setResetMsg] = useState('');
  /** null: no tick or cross (staff login never tells if an email is known). */
  const [resetOk, setResetOk] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const login = String(f.get('email') ?? '').trim();
    const password = String(f.get('password') ?? '');
    setBusy(true);
    setError('');
    try {
      const body = kind === 'team' ? { login, password } : { email: login, password };
      const r = await api<{ accessToken: string; setPassword?: string }>(`/auth/${kind}/login`, { method: 'POST', json: body });
      // First login of an admin with the emailed password: choose their own first.
      if (r.setPassword) return router.push(`/set-password#token=${r.setPassword}`);
      setAccessToken(r.accessToken);
      if (kind === 'team') markTeamDevice();
      router.push(kind === 'team' ? '/team' : '/admin');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  }

  async function forgot(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    setSending(true);
    setResetMsg('');
    try {
      const r = await api<{ ok?: boolean; message: string }>(`/auth/${kind}/forgot-password`, { method: 'POST', json: { email } });
      setResetOk(r.ok ?? null);
      setResetMsg(r.message);
    } catch (err) {
      setResetOk(kind === 'team' ? false : null);
      setResetMsg(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  }

  if (kind === 'staff')
    return (
      <div className="card lit" style={{ maxWidth: 420, margin: 'auto' }}>
        <h1>Staff login</h1>
        {error ? <div className="errors">{error}</div> : null}
        <form onSubmit={submit}>
          <label>Email</label>
          <input name="email" type="email" required autoComplete="username" />
          <label>Password</label>
          <input name="password" type="password" required autoComplete="current-password" />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </div>
        </form>
        <details style={{ marginTop: 14 }} open={!!resetMsg || undefined}>
          <summary className="small">Forgot password?</summary>
          <form onSubmit={forgot} style={{ marginTop: 8 }}>
            <label>Staff email</label>
            <input name="email" type="email" required />
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn ghost small">Email me a reset link</button>
            </div>
          </form>
          {resetMsg ? (
            <p className="small" role="status" style={{ marginTop: 8 }}>
              {resetMsg}
            </p>
          ) : null}
        </details>
      </div>
    );

  return (
    <div className="card glass lit" style={{ maxWidth: 420, margin: 'auto' }}>
      <h1>My Team</h1>
      <p className="sub">Captains: use your email or Team ID. Managers: use your email or Manager ID, and see all your teams.</p>
      {error ? <div className="errors">{error}</div> : null}
      <form onSubmit={submit}>
        <label>Email, Team ID or Manager ID</label>
        <input name="email" type="text" required autoComplete="username" placeholder="name@email.com, FF-0001 or MG-0001" />
        <label>Password</label>
        <input name="password" type="password" required autoComplete="current-password" />
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn" disabled={busy}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </div>
      </form>
      <details style={{ marginTop: 16 }} open={!!resetMsg || sending || undefined}>
        <summary className="small">Forgot or didn&apos;t get the password?</summary>
        <form onSubmit={forgot} style={{ marginTop: 8 }}>
          <label>Captain or manager email</label>
          <input name="email" type="email" required />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost small" disabled={sending}>
              {sending ? 'Checking…' : 'Email me a link to set a password'}
            </button>
          </div>
        </form>
        {resetMsg ? (
          <p className={`reset-msg${resetOk === null ? '' : resetOk ? ' yes' : ' no'}`} role={resetOk === false ? 'alert' : 'status'}>
            {resetOk === null ? null : <b aria-hidden="true">{resetOk ? '✓' : '✕'}</b>}
            <span>{resetMsg}</span>
          </p>
        ) : null}
      </details>
    </div>
  );
}
