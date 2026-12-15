'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { statusText, when, type MatchStatus } from '@/lib/competition';

interface TeamMatch {
  id: string;
  no: number;
  map: string | null;
  status: MatchStatus;
  scheduledAt: string | null;
  cancelReason?: string | null;
  checkedIn: boolean;
  canCheckIn: boolean;
  room: { roomId: string; roomPassword: string } | null;
  result: { place: number | null; kills: number; rounds?: number | null; noShow: boolean; points: number } | null;
  lobby?: string | null;
}
export interface TeamStage {
  stage: string;
  stageStatus: string;
  group: string;
  slot: number | null;
  matches: TeamMatch[];
}

/** My Team → my group and matches (old site viewTeamDash): check in, room details, my results. */
export function useTeamMatches() {
  const [data, setData] = useState<TeamStage[] | null>(null);
  const load = () => api<TeamStage[]>('/team/me/matches').then(setData, () => setData([]));
  useEffect(() => {
    void load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, []);
  return { data, reload: load };
}

export function TeamMatches({ data, reload }: { data: TeamStage[]; reload: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function checkIn(id: string) {
    setMsg(null);
    try {
      await api(`/team/me/matches/${id}/checkin`, { method: 'POST' });
      setMsg('Checked in ✅');
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not check in.');
    }
  }
  if (!data.length) return null;
  return (
    <>
      {msg ? <div className="notice">{msg}</div> : null}
      {data.map((s) => {
        const total = s.matches.reduce((a, m) => a + (m.result?.points ?? 0), 0);
        return (
          <div key={s.stage} className="card" style={{ marginTop: 14 }}>
            <div className="row between">
              <h3 style={{ margin: 0 }}>
                {s.stage} · {s.group} {s.slot ? `· Slot ${s.slot}` : ''}
              </h3>
              <span className="small muted">{total} points so far</span>
            </div>
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>Match</th>
                    <th>When</th>
                    <th>Map</th>
                    <th>Status</th>
                    <th>Room</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {s.matches.map((m) => (
                    <tr key={m.id}>
                      <td>{m.lobby ? `${m.lobby} · ${m.no}` : m.no}</td>
                      <td>{when(m.scheduledAt)}</td>
                      <td>{m.map ?? 'TBA'}</td>
                      <td>
                        {m.checkedIn ? (
                          '✅ Checked in'
                        ) : m.canCheckIn ? (
                          <button type="button" className="btn small" onClick={() => checkIn(m.id)}>
                            Check in
                          </button>
                        ) : (
                          statusText(m)
                        )}
                      </td>
                      <td>
                        {m.room ? (
                          <span>
                            ID <b>{m.room.roomId}</b> · Pass <b>{m.room.roomPassword}</b>
                          </span>
                        ) : (
                          <span className="muted small">{m.cancelReason ?? '15 min before start'}</span>
                        )}
                      </td>
                      <td>
                        {m.result
                          ? m.result.noShow
                            ? 'No-show'
                            : m.result.rounds != null
                              ? `${m.result.rounds === 4 ? 'Won' : 'Lost'} · ${m.result.rounds} rounds · ${m.result.kills} kills`
                              : `#${m.result.place} · ${m.result.kills} kills · ${m.result.points} pts`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ marginTop: 6 }}>
              Check in up to 1 hour before each match. Never share the room details. Join with your slot number.
            </p>
          </div>
        );
      })}
    </>
  );
}
