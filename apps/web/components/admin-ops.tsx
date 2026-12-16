'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { PrivateShot } from './private-shot';

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () =>
    api<T>(path).then(
      (d) => (setData(d), setErr(null)),
      (e) => setErr(e instanceof ApiError ? e.message : 'Could not load.'),
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return { data, setData, err, setErr, load };
}
const ist = (d: string) =>
  new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ---------------------------------------------------------------- complaints
interface Complaint {
  id: string;
  team: string;
  match: string | null;
  matchId: string | null;
  reason: string;
  status: 'OPEN' | 'ANSWERED' | 'CLOSED';
  answer: string | null;
  onRecord: string | null;
  hasShot: boolean;
  createdAt: string;
}
export function AdminComplaints({ tournamentId, onChanged, onFix }: { tournamentId: string; onChanged: () => void; onFix: (matchId: string) => void }) {
  const { data, setData, err, setErr } = useLoad<Complaint[]>(`/admin/tournaments/${tournamentId}/complaints`);
  if (!data) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  async function answer(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const close = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('data-close') === '1';
    try {
      setData(await api<Complaint[]>(`/admin/complaints/${id}/answer`, { method: 'POST', json: { answer: String(fd.get('answer')), close } }));
      onChanged();
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Could not save.');
    }
  }
  return (
    <>
      <h1>Complaints</h1>
      <p className="sub">
        {data.filter((c) => c.status === 'OPEN').length} open · check the screenshot, then keep the result or fix it. Fixing updates the standings straight away.
      </p>
      {err ? <div className="errors">{err}</div> : null}
      {!data.length ? <p className="muted">No complaints.</p> : null}
      {data.map((c) => (
        <div key={c.id} className={`card complaint ${c.status === 'OPEN' ? 'open' : ''}`}>
          <div className="cmp-shot">{c.hasShot ? <PrivateShot path={`/admin/complaints/${c.id}/screenshot`} alt={`Screenshot from ${c.team}`} /> : <div className="noshot">No screenshot</div>}</div>
          <div className="cmp-body">
            <div className="row between">
              <div>
                <b>{c.team}</b>{' '}
                <span className="muted small">
                  · {c.match ?? 'General'} · {ist(c.createdAt)}
                </span>
              </div>
              <span className={`badge ${c.status === 'OPEN' ? 'b-warn' : 'b-ok'}`}>{c.status.toLowerCase()}</span>
            </div>
            <p className="cmp-reason">“{c.reason}”</p>
            {c.match ? (
              <div className="small muted">
                Result on record: <b style={{ color: 'var(--ink)' }}>{c.onRecord ?? 'not published yet'}</b>
              </div>
            ) : null}
            {c.answer ? (
              <div className="small" style={{ marginTop: 6 }}>
                Reply sent: {c.answer}
              </div>
            ) : null}
            {c.status !== 'CLOSED' ? (
              <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => answer(e, c.id)}>
                <input name="answer" placeholder="Reply to the team" required maxLength={1000} style={{ flex: 1, minWidth: 160 }} />
                <button className="btn small">Reply</button>
                <button className="btn small ghost" data-close="1">
                  Reply &amp; close
                </button>
                {c.matchId && c.onRecord ? (
                  <button type="button" className="btn small ghost" onClick={() => onFix(c.matchId!)}>
                    ✎ Fix result
                  </button>
                ) : null}
              </form>
            ) : null}
          </div>
        </div>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- activity log
export function AdminLog() {
  const { data, err } = useLoad<Array<{ at: string; who: string; action: string; summary: string }>>('/admin/log?limit=300');
  if (!data) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  return (
    <>
      <h1>Activity log</h1>
      <p className="sub">The last 300 changes, newest first.</p>
      <div className="tw log-list">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r, i) => (
              <tr key={i}>
                <td>{ist(r.at)}</td>
                <td className="small">{r.who}</td>
                <td>{r.action.replace(/[._]/g, ' ')}</td>
                <td className="small">{r.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Teams as a CSV file (old site Export CSV), made in the browser from the admin Teams list. */
export function downloadCsv(name: string, rows: Array<Array<string | number | null | undefined>>) {
  // Cells starting with = + - @ are prefixed so spreadsheets don't run them as formulas.
  const cell = (v: string | number | null | undefined) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
