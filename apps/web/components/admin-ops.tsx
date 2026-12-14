'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';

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
const ist = (d: string) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ---------------------------------------------------------------- WhatsApp + emails
interface Messages {
  email: { pending: number; sent: number; failed: number };
  failed: Array<{ to: string; template: string; error: string | null; at: string }>;
  whatsapp: Array<{ key: string; team: string; mobile: string; text: string; at: string; sent: boolean }>;
}
export function AdminWhatsapp({ tournamentId }: { tournamentId: string }) {
  const { data, setData, err } = useLoad<Messages>(`/admin/tournaments/${tournamentId}/messages`);
  const [filter, setFilter] = useState<'queued' | 'sent' | 'all'>('queued');
  if (!data) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  const list = data.whatsapp.filter((w) => (filter === 'all' ? true : filter === 'sent' ? w.sent : !w.sent));
  async function send(w: Messages['whatsapp'][number]) {
    const num = w.mobile.length === 10 ? '91' + w.mobile : w.mobile;
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(w.text)}`, '_blank', 'noopener');
    await api(`/admin/tournaments/${tournamentId}/whatsapp-sent`, { method: 'POST', json: { key: w.key, mobile: w.mobile } }).catch(() => undefined);
    setData((d) => (d ? { ...d, whatsapp: d.whatsapp.map((x) => (x.key === w.key ? { ...x, sent: true } : x)) } : d));
  }
  return (
    <>
      <h1>Messages</h1>
      <div className="card">
        <h3>Emails (Brevo)</h3>
        <p>
          {data.email.sent} sent · {data.email.pending} waiting · {data.email.failed ? <span className="bad">{data.email.failed} failed</span> : '0 failed'}
        </p>
        {data.failed.length ? (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>To</th>
                  <th>Email</th>
                  <th>Why</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {data.failed.map((f, i) => (
                  <tr key={i}>
                    <td>{f.to}</td>
                    <td>{f.template}</td>
                    <td className="small">{f.error}</td>
                    <td>{ist(f.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
      <div className="row between">
        <h2>WhatsApp queue</h2>
        <div className="seg">
          {(['queued', 'sent', 'all'] as const).map((k) => (
            <a key={k} href={`#${k}`} className={filter === k ? 'on' : ''} onClick={(e) => (e.preventDefault(), setFilter(k))}>
              {k === 'queued' ? `To send · ${data.whatsapp.filter((w) => !w.sent).length}` : k === 'sent' ? 'Sent' : 'All'}
            </a>
          ))}
        </div>
      </div>
      <p className="small muted">Send opens WhatsApp with the message ready for the captain. Press send there, then come back.</p>
      {list.length ? (
        <div className="grid g2">
          {list.slice(0, 200).map((w) => (
            <div key={w.key} className="card">
              <div className="row between">
                <b>{w.team}</b>
                <span className="small muted">{ist(w.at)}</span>
              </div>
              <p className="small" style={{ margin: '6px 0' }}>
                {w.text}
              </p>
              <button type="button" className={`btn small ${w.sent ? 'ghost' : 'green'}`} onClick={() => send(w)}>
                {w.sent ? 'Send again' : 'Send on WhatsApp'}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Nothing here.</p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- complaints
interface Complaint {
  id: string;
  team: string;
  match: string | null;
  reason: string;
  status: 'OPEN' | 'ANSWERED' | 'CLOSED';
  answer: string | null;
  createdAt: string;
}
export function AdminComplaints({ tournamentId }: { tournamentId: string }) {
  const { data, setData, err, setErr } = useLoad<Complaint[]>(`/admin/tournaments/${tournamentId}/complaints`);
  if (!data) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  async function answer(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const close = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('data-close') === '1';
    try {
      setData(await api<Complaint[]>(`/admin/complaints/${id}/answer`, { method: 'POST', json: { answer: String(fd.get('answer')), close } }));
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Could not save.');
    }
  }
  return (
    <>
      <h1>Complaints</h1>
      {err ? <div className="errors">{err}</div> : null}
      {!data.length ? <p className="muted">No complaints.</p> : null}
      {data.map((c) => (
        <div key={c.id} className={`card complaint ${c.status === 'OPEN' ? 'open' : ''}`}>
          <div className="row between">
            <b>{c.team}</b>
            <span className={`badge ${c.status === 'OPEN' ? 'b-warn' : 'b-ok'}`}>{c.status.toLowerCase()}</span>
          </div>
          <p className="small muted" style={{ margin: '4px 0' }}>
            {c.match ?? 'General'} · {ist(c.createdAt)}
          </p>
          <p>{c.reason}</p>
          {c.answer ? <p className="small">Answer: {c.answer}</p> : null}
          {c.status !== 'CLOSED' ? (
            <form className="row" onSubmit={(e) => answer(e, c.id)}>
              <input name="answer" placeholder="Reply to the team" required maxLength={1000} style={{ flex: 1 }} />
              <button className="btn small">Reply</button>
              <button className="btn small ghost" data-close="1">
                Reply &amp; close
              </button>
            </form>
          ) : null}
          {c.status !== 'CLOSED' && c.match ? <p className="small muted">To fix the points, open Results → Published results for that match.</p> : null}
        </div>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- ads
interface Ad {
  id: string;
  sponsor: string | null;
  message: string | null;
  mediaKey: string | null;
  mediaType: string | null;
  linkUrl: string | null;
  isActive: boolean;
}
export function AdminAds({ tournamentId }: { tournamentId: string }) {
  const { data, setData, err, setErr } = useLoad<Ad[]>(`/admin/tournaments/${tournamentId}/ads`);
  const [msg, setMsg] = useState<string | null>(null);
  async function call(p: Promise<Ad[]>, ok: string) {
    setMsg(null);
    try {
      setData(await p);
      setErr(null);
      setMsg(ok);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Could not save.');
    }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? '').trim() || undefined;
    void call(api<Ad[]>(`/admin/tournaments/${tournamentId}/ads`, { method: 'POST', json: { sponsor: v('sponsor'), message: v('message'), mediaUrl: v('mediaUrl'), mediaType: v('mediaType'), linkUrl: v('linkUrl'), isActive: true } }), 'Ad added. It shows on the Overview page.');
    e.currentTarget.reset();
  }
  if (!data) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;
  return (
    <>
      <h1>Ads</h1>
      <p className="sub">Sponsor messages on the Overview page. Images and videos are links (https://) to a file hosted elsewhere.</p>
      {err ? <div className="errors">{err}</div> : null}
      {msg ? <div className="notice">{msg}</div> : null}
      <form className="card" onSubmit={add}>
        <div className="grid g2">
          <label>
            Sponsor
            <input name="sponsor" maxLength={80} />
          </label>
          <label>
            Link when clicked (optional)
            <input name="linkUrl" type="url" placeholder="https://" />
          </label>
          <label>
            Image or video link (optional)
            <input name="mediaUrl" type="url" placeholder="https://…/banner.jpg" />
          </label>
          <label>
            Type
            <select name="mediaType" defaultValue="image">
              <option value="image">Image</option>
              <option value="video">Video (mp4)</option>
            </select>
          </label>
        </div>
        <label>
          Message
          <textarea name="message" rows={2} maxLength={300} />
        </label>
        <button className="btn">Add ad</button>
      </form>
      {data.map((a) => (
        <div key={a.id} className="card row between">
          <div>
            <b>{a.sponsor ?? 'Ad'}</b> <span className={`badge ${a.isActive ? 'b-ok' : 'b-warn'}`}>{a.isActive ? 'showing' : 'hidden'}</span>
            <p className="small" style={{ margin: '4px 0' }}>
              {a.message}
            </p>
            {a.mediaKey ? <span className="small muted">{a.mediaType}: {a.mediaKey}</span> : null}
          </div>
          <div className="row">
            <button type="button" className="btn small ghost" onClick={() => call(api<Ad[]>(`/admin/ads/${a.id}`, { method: 'PATCH', json: { isActive: !a.isActive } }), a.isActive ? 'Ad hidden.' : 'Ad showing.')}>
              {a.isActive ? 'Hide' : 'Show'}
            </button>
            <button type="button" className="btn small red" onClick={() => call(api<Ad[]>(`/admin/ads/${a.id}`, { method: 'DELETE' }), 'Ad deleted.')}>
              Delete
            </button>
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
      <div className="tw">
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
