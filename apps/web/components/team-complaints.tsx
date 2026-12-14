'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { TeamStage } from './team-matches';

interface Mine {
  id: string;
  reason: string;
  status: string;
  answer: string | null;
  createdAt: string;
}

/** My Team → raise a complaint about a match (old site: within 30 minutes, with details). */
export function TeamComplaints({ stages }: { stages: TeamStage[] }) {
  const [list, setList] = useState<Mine[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => api<Mine[]>('/team/me/complaints').then(setList, () => undefined);
  useEffect(() => {
    void load();
  }, []);
  const matches = stages.flatMap((s) => s.matches.filter((m) => m.result).map((m) => ({ id: m.id, label: `${s.stage} · ${s.group} · Match ${m.no}` })));
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    try {
      await api('/team/me/complaints', { method: 'POST', json: { reason: String(fd.get('reason')), matchId: String(fd.get('matchId') || '') || undefined } });
      setMsg({ ok: true, text: 'Complaint sent. The organiser will reply here.' });
      form.reset();
      void load();
    } catch (x) {
      setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'Could not send.' });
    }
  }
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>Complaints</h3>
      <p className="small muted">Raise a complaint within 30 minutes of the match. Keep your screenshot ready; the organiser may ask for it.</p>
      {msg ? <div className={msg.ok ? 'notice' : 'errors'}>{msg.text}</div> : null}
      <form onSubmit={send}>
        <label>
          Match
          <select name="matchId" defaultValue="">
            <option value="">General</option>
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          What happened?
          <textarea name="reason" rows={3} minLength={5} maxLength={1000} required />
        </label>
        <button className="btn small">Send complaint</button>
      </form>
      {list.map((c) => (
        <div key={c.id} className="small" style={{ borderTop: '1px solid var(--line)', marginTop: 10, paddingTop: 8 }}>
          <span className={`badge ${c.status === 'OPEN' ? 'b-warn' : 'b-ok'}`}>{c.status.toLowerCase()}</span> {c.reason}
          {c.answer ? <div>Organiser: {c.answer}</div> : null}
        </div>
      ))}
    </div>
  );
}
