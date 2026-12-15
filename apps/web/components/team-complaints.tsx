'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { fitImage, IMAGE_TYPES } from '@/lib/upload';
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
  const [busy, setBusy] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const shot = fd.get('shot');
    setBusy(true);
    setMsg(null);
    try {
      // Made ready first, so a wrong file is refused before the complaint is sent.
      const image = shot instanceof File && shot.size ? await fitImage(shot, 1280, 1280, false) : null;
      const r = await api<{ id: string }>('/team/me/complaints', { method: 'POST', json: { reason: String(fd.get('reason')), matchId: String(fd.get('matchId') || '') || undefined } });
      let sent = 'Complaint sent. The organiser will reply here.';
      if (image) {
        const body = new FormData();
        body.append('file', image, 'screenshot');
        await api(`/team/me/complaints/${r.id}/screenshot`, { method: 'POST', body }).catch(() => {
          sent = 'Complaint sent, but the screenshot could not be uploaded. Keep it ready; the organiser may ask for it.';
        });
      }
      setMsg({ ok: true, text: sent });
      form.reset();
      void load();
    } catch (x) {
      setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'Could not send.' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>Complaints</h3>
      <p className="small muted">Raise a complaint within 30 minutes of the match. Add your screenshot so the organiser can check it.</p>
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
        <label>
          Screenshot (PNG, JPG or WEBP)
          <input type="file" name="shot" accept={IMAGE_TYPES} />
        </label>
        <button className="btn small" disabled={busy}>
          {busy ? 'Sending…' : 'Send complaint'}
        </button>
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
