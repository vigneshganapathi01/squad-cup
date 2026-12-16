'use client';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Errors } from '@/lib/look';
import { useAuthed } from '@/lib/use-session';
import { Ask } from './ask';

interface Staff {
  id: string;
  code: string | null;
  name: string;
  email: string;
  mobile: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  isSuper: boolean;
  isMe: boolean;
}
type Confirm = { s: Staff; kind: 'stop' | 'password' };

/** Admin → Admins (super admin only): who can open the admin pages. New admins get their login by email. */
export function AdminStaff() {
  const { data, setData, state, error } = useAuthed<Staff[]>('/admin/staff');
  const [editing, setEditing] = useState<string | null>(null);
  const [ask, setAsk] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [fail, setFail] = useState<ApiError | null>(null);

  async function run(path: string, method: 'POST' | 'PATCH', json: unknown, ok: string) {
    setBusy(true);
    setDone('');
    setFail(null);
    try {
      setData(await api<Staff[]>(path, { method, json }));
      setDone(ok);
      setEditing(null);
      return true;
    } catch (e) {
      setFail(e instanceof ApiError ? e : new ApiError('Something went wrong.', 0));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const read = (form: HTMLFormElement) => {
    const f = new FormData(form);
    return { name: String(f.get('name')).trim(), email: String(f.get('email') ?? '').trim().toLowerCase(), mobile: String(f.get('mobile')).trim() };
  };
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const b = read(form);
    if (await run('/admin/staff', 'POST', b, `${b.name} is now an admin. The login details are on their way to ${b.email}.`)) form.reset();
  }
  function save(e: FormEvent<HTMLFormElement>, s: Staff) {
    e.preventDefault();
    const b = read(e.currentTarget);
    const moved = !s.isSuper && b.email !== s.email;
    void run(
      `/admin/staff/${s.id}`,
      'PATCH',
      s.isSuper ? { name: b.name, mobile: b.mobile } : b,
      `${b.name} saved.${moved && s.isActive ? ` A new password is on its way to ${b.email}.` : ''}`,
    );
  }

  if (state === 'error') return <div className="errors">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      <h1>Admins</h1>
      <p className="sub">Give people their own admin login. Admins can use everything except Ads &amp; sponsors and this page.</p>
      {fail ? <Errors title="Please fix:" message={fail.message} errors={fail.errors} /> : null}
      {done ? (
        <div className="notice" role="status">
          {done}
        </div>
      ) : null}
      <form className="card" onSubmit={add}>
        <h3>Add an admin</h3>
        <div className="staff-fields">
          <Fields />
        </div>
        <p className="small muted" style={{ margin: '10px 0' }}>
          Their email and a password are sent to this email address. They choose their own password when they first sign in.
        </p>
        <button className="btn" disabled={busy}>
          {busy ? 'Please wait…' : 'Give admin access'}
        </button>
      </form>
      <div className="tw staff-list">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Name</th>
              <th>Email</th>
              <th>Number</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.map((s) =>
              editing === s.id ? (
                <tr key={s.id}>
                  <td colSpan={6}>
                    <form onSubmit={(e) => save(e, s)}>
                      <b>Edit {s.code ?? s.name}</b>
                      <div className="staff-fields">
                        <Fields s={s} />
                      </div>
                      <p className="small muted" style={{ margin: '10px 0' }}>
                        {s.isSuper ? 'The super admin email cannot be changed here.' : 'If you change the email, a new password is sent to the new address and the old login stops.'}
                      </p>
                      <div className="row">
                        <button className="btn small" disabled={busy}>
                          Save
                        </button>
                        <button type="button" className="btn small ghost" onClick={() => setEditing(null)}>
                          Cancel
                        </button>
                        {s.isSuper ? null : s.isActive ? (
                          <>
                            <button type="button" className="btn small ghost" disabled={busy} onClick={() => setAsk({ s, kind: 'password' })}>
                              Send new password
                            </button>
                            <button type="button" className="btn small ghost" disabled={busy} onClick={() => setAsk({ s, kind: 'stop' })}>
                              Stop access
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn small ghost" disabled={busy} onClick={() => void run(`/admin/staff/${s.id}`, 'PATCH', { isActive: true }, `${s.name} has access again.`)}>
                            Give access again
                          </button>
                        )}
                      </div>
                    </form>
                  </td>
                </tr>
              ) : (
                <tr key={s.id}>
                  <td>{s.code ?? '–'}</td>
                  <td>
                    <b>{s.name}</b>
                    {s.isMe ? <span className="muted small"> (you)</span> : null}
                  </td>
                  <td style={{ overflowWrap: 'anywhere' }}>{s.email}</td>
                  <td>{s.mobile ?? '–'}</td>
                  <td>
                    {s.isSuper ? (
                      <span className="badge b-acc">Super admin</span>
                    ) : !s.isActive ? (
                      <span className="badge b-bad">Access stopped</span>
                    ) : s.mustChangePassword ? (
                      <span className="badge b-warn">Waiting for first sign-in</span>
                    ) : (
                      <span className="badge b-ok">Admin</span>
                    )}
                  </td>
                  <td>
                    <button type="button" className="btn small ghost" onClick={() => (setFail(null), setDone(''), setEditing(s.id))}>
                      Edit
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      {ask ? (
        <Ask
          msg={
            ask.kind === 'stop'
              ? `Stop admin access for ${ask.s.name}? They are signed out at once. You can give it back later.`
              : `Send ${ask.s.name} a new password? The old one stops working and they are signed out.`
          }
          onNo={() => setAsk(null)}
          onYes={() => {
            const { s, kind } = ask;
            setAsk(null);
            if (kind === 'stop') void run(`/admin/staff/${s.id}`, 'PATCH', { isActive: false }, `${s.name} no longer has access.`);
            else void run(`/admin/staff/${s.id}/send-login`, 'POST', undefined, `A new password is on its way to ${s.email}.`);
          }}
        />
      ) : null}
    </>
  );
}

function Fields({ s }: { s?: Staff }) {
  return (
    <>
      <label>
        Name *
        <input name="name" required minLength={2} maxLength={80} defaultValue={s?.name} autoComplete="off" />
      </label>
      <label>
        Email *
        <input name="email" type="email" required maxLength={191} defaultValue={s?.email} readOnly={s?.isSuper} autoComplete="off" />
      </label>
      <label>
        Number *
        <input name="mobile" type="tel" inputMode="numeric" required pattern="[6-9][0-9]{9}" title="10 digits starting 6–9" placeholder="10 digits" defaultValue={s?.mobile ?? ''} autoComplete="off" />
      </label>
    </>
  );
}
