'use client';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Errors, StatusBadge } from '@/lib/look';
import type { Member, TeamStatus } from '@/lib/types';
import { useAuthed } from '@/lib/use-session';
import { toPayload } from './admin-team-tools';
import { blank, PlayerFields, PlayerRow, TeamForm } from './team-form';

const maskMobile = (m: string) => (m ? m.slice(0, 2) + 'xxxxxx' + m.slice(-2) : '');

/** My Team → Players (demo squadCard): edit freely until the admin approves; after that, ask for a substitute. */
export function SquadCard({ name, status, members, onSaved }: { name: string; status: TeamStatus; members: Member[]; onSaved: () => void }) {
  const open = status === 'PENDING' || status === 'WAITLIST';
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useState(false);

  if (open && editing)
    return (
      <div className="card" style={{ gridColumn: '1 / -1' }}>
        <div className="row between">
          <h3>Edit players</h3>
          <button type="button" className="btn ghost small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
        <p className="small muted">Player 1 is the captain: their email is the team login. Only the organiser can change the team name.</p>
        <TeamForm
          edit
          nameLocked
          loginLink={false}
          initial={toPayload(name, members)}
          submitLabel="Save players"
          onSubmit={async (payload) => {
            await api('/team/me/squad', { method: 'PATCH', json: payload });
            setEditing(false);
            setDone(true);
            onSaved();
          }}
        />
      </div>
    );

  return (
    <div className="card">
      <div className="row between">
        <h3>Players</h3>
        <button
          type="button"
          className="btn ghost small"
          disabled={!open}
          title={open ? undefined : 'Your team is approved: players are locked'}
          onClick={() => {
            setDone(false);
            setEditing(true);
          }}
        >
          Edit players
        </button>
      </div>
      {done ? <div className="notice">Players saved.</div> : null}
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>In Game Name</th>
              <th>UID</th>
              <th>Mobile</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.slot}>
                <td>{m.isSub ? 'Sub' : `${m.slot}${m.isCaptain ? ' 👑' : ''}`}</td>
                <td>{m.ign}</td>
                <td>{m.gameUid}</td>
                <td>{maskMobile(m.mobile)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>
        {open
          ? 'You can change your players until the admin approves your team.'
          : status === 'APPROVED'
            ? 'Your team is approved, so players are locked. Need a change? Ask for a substitute below.'
            : 'Need a change to your players? Ask the organiser.'}
      </p>
    </div>
  );
}

interface MySub {
  id: string;
  slot: number;
  ign: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  answer: string | null;
  createdAt: string;
}

/** My Team → Substitute request (demo subRequestCard). Only for approved teams; the organiser decides. */
export function SubRequestCard({ members, onDecided }: { members: Member[]; onDecided?: () => void }) {
  const { data: mine, reload } = useAuthed<MySub[]>('/team/me/substitutes');
  const main = members.filter((m) => !m.isSub).sort((a, b) => a.slot - b.slot);
  const sub = members.find((m) => m.isSub);
  const fromSub = (): PlayerRow => (sub ? { ign: sub.ign, uid: sub.gameUid, mobile: sub.mobile, email: sub.email ?? '' } : blank());
  const [out, setOut] = useState(1);
  const [row, setRow] = useState<PlayerRow>(fromSub);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [sent, setSent] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await api('/team/me/substitutes', { method: 'POST', json: { slot: out, ...row, reason: reason.trim() || undefined } });
      setSent(true);
      setReason('');
      setRow(fromSub());
      reload();
      onDecided?.();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError('Something went wrong. Please try again.', 0));
    } finally {
      setBusy(false);
    }
  }

  const leaving = (slot: number) => main.find((m) => m.slot === slot)?.ign ?? `Player ${slot}`;
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>Substitute request</h3>
      <p className="small muted">A player can&apos;t play? Ask here. The organiser approves it before the change counts.</p>
      {error ? <Errors title="Not sent:" message={error.message} errors={error.errors} /> : null}
      {sent ? <div className="notice">Request sent to the organiser.</div> : null}
      <form onSubmit={send} noValidate>
        <label htmlFor="subOut">Player who leaves</label>
        <select id="subOut" value={out} onChange={(e) => setOut(Number(e.target.value))}>
          {main.map((m) => (
            <option key={m.slot} value={m.slot}>
              {m.slot}. {m.ign}
              {m.isCaptain ? ' (captain)' : ''}
            </option>
          ))}
        </select>
        <PlayerFields
          sub
          title="Player who comes in"
          note={
            sub
              ? 'Filled with your registered substitute. Change it for someone else.'
              : 'If the captain leaves, the new player needs an email: it becomes the team login.'
          }
          row={row}
          uidLabel="Free Fire UID"
          emailRequired={out === 1}
          onChange={(k, v) => setRow((r) => ({ ...r, [k]: v }))}
        />
        <label htmlFor="subReason">Reason</label>
        <textarea
          id="subReason"
          rows={2}
          maxLength={255}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="For example: exams, phone broken"
        />
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn small" disabled={busy}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </form>
      {mine?.length ? (
        <div style={{ marginTop: 10 }}>
          {mine.map((r) => (
            <p key={r.id} className="small">
              • {leaving(r.slot)} → <b>{r.ign}</b> —{' '}
              <StatusBadge status={r.status === 'PENDING' ? 'PENDING' : r.status === 'APPROVED' ? 'APPROVED' : 'REJECTED'} />
              {r.answer ? ` · ${r.answer}` : ''}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
