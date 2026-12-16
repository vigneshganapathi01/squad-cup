'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CGroup, CMatch, Competition, CStage, PLACEMENT_POINTS, RESULT_LABEL, StandingRow, statusText, TeamRef, when } from '@/lib/competition';
import { Avatar, fmtDate, fmtTime } from '@/lib/look';

/** Public competition data (stages, groups, matches, standings); refreshed every 30 s while the page is open. */
export function useCompetition(slug: string | undefined) {
  const [c, setC] = useState<Competition | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!slug) return;
    let live = true;
    const load = () =>
      api<Competition>(`/tournaments/${slug}/competition`)
        .then((d) => live && setC(d))
        .catch((e) => live && setErr(e instanceof Error ? e.message : 'Could not load.'));
    void load();
    const id = setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [slug]);
  return { c, err };
}

/** The stage shown: ?stage=N, else the running stage, else the last finished one. */
export function pickStage(c: Competition, wanted: string | null): CStage | null {
  if (!c.stages.length) return null;
  const n = wanted === null ? NaN : Number(wanted);
  if (Number.isInteger(n) && c.stages[n]) return c.stages[n];
  return c.stages.find((s) => s.status === 'published') ?? c.stages[c.stages.length - 1];
}

export function StagePicker({ c, st, base }: { c: Competition; st: CStage; base: string }) {
  if (c.stages.length < 2) return null;
  return (
    <div className="seg" style={{ marginBottom: 12 }}>
      {c.stages.map((s, i) => (
        <Link key={s.id} href={`${base}?stage=${i}`} className={s.id === st.id ? 'on' : ''}>
          {s.name}
        </Link>
      ))}
    </div>
  );
}

export const NotYet = ({ what }: { what: string }) => <p className="muted">{what} appear here when the organiser publishes Stage 1.</p>;

/** Group name for matches: a paired stage's room is 'Lobby A vs B'. */
export const roomName = (g: CGroup) => (g.kind === 'lobby' ? `Lobby ${g.name}` : g.name);

export function GroupCards({ st }: { st: CStage }) {
  const lobbies = st.groups.filter((g) => g.kind === 'lobby');
  return (
    <>
      {st.kind === 'paired' ? (
        <p className="small muted">
          Groups play each other in lobbies of 12{lobbies.length ? `: ${lobbies.map((g) => g.name).join(', ')}` : ''}. Points count for each team&apos;s own
          group.
        </p>
      ) : null}
      {st.kind === 'cs' ? <p className="small muted">ClashSquad: each pair plays best of {st.bestOf ?? 1}; the winner goes through.</p> : null}
      <div className="grid g4">
        {st.groups
          .filter((g) => g.kind !== 'lobby')
          .map((g) => (
            <div key={g.id} className="groupcard">
              <h3>
                {g.name} <span className="muted small">{g.teams.length} teams</span>
              </h3>
              <ol>
                {g.teams.map((t) => (
                  <li key={t.id}>
                    <TeamName t={t} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
      </div>
    </>
  );
}

type Row = { st: CStage; g: CGroup; m: CMatch };
export function MatchList({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div className="grid g3">
      {rows.map(({ st, g, m }) => (
        <div key={m.id} className={`mcard${m.status === 'LIVE' ? ' is-live' : ''}`} data-map={m.map ? m.map.toLowerCase().replace(/\s+/g, '-') : undefined}>
          <div className="row between">
            <span className="small muted">
              {st.name} · {roomName(g)}
            </span>
            <span className={`badge ${m.status === 'LIVE' ? 'b-bad b-live' : m.resultStatus === 'APPROVED' ? 'b-ok' : 'b-warn'}`}>
              {m.resultStatus === 'APPROVED' ? 'Result' : m.resultStatus === 'SUBMITTED' ? 'Being checked' : statusText(m)}
            </span>
          </div>
          <div className="mtitle">
            {st.kind === 'cs' ? 'Game' : 'Match'} {m.no} · {st.kind === 'cs' ? 'ClashSquad' : (m.map ?? 'Map TBA')}
          </div>
          {m.status === 'LIVE' && m.scheduledAt ? (
            <div className="small muted lv-when">
              <b className="lv-time">{fmtTime(m.scheduledAt)}</b> <span className="lv-date">{fmtDate(m.scheduledAt)}</span>
            </div>
          ) : (
            <div className="small muted">{when(m.scheduledAt)}</div>
          )}
          {m.cancelReason ? (
            <p className="small" style={{ margin: 0 }}>
              Reason: {m.cancelReason}. If it gets a new time, it will be shown here.
            </p>
          ) : null}
          {m.resultStatus === 'APPROVED' && st.kind === 'cs' ? (
            <p className="small" style={{ margin: 0 }}>
              🏆 Won by <b>{m.results.find((r) => r.rounds === 4)?.team.name ?? '—'}</b> ({m.results.map((r) => r.rounds ?? 0).join('–')})
            </p>
          ) : m.resultStatus === 'APPROVED' ? (
            <p className="small" style={{ margin: 0 }}>
              🏆 Booyah: <b>{m.results.find((r) => r.place === 1)?.team.name ?? '—'}</b> · <Link href={`/match?id=${m.id}`}>Check result →</Link>
            </p>
          ) : g.teams.length ? (
            <div className="avs" aria-label={`${g.teams.length} teams`}>
              {g.teams.slice(0, 4).map((x) => (
                <Avatar key={x.id} name={x.name} logoUrl={x.logoUrl} size={22} />
              ))}
              {g.teams.length > 4 ? <span className="small muted">+{g.teams.length - 4}</span> : null}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

// ---------- standings (same markup and rules as the demo site's leaderboard) ----------

/** UI only: a team's animation theme from a word in its name, shown as a tag and a row effect on the leaderboards. */
const TEAM_FX: Record<string, { tag: string; words: string[]; icon: string }> = {
  ember: {
    tag: 'Fire',
    words: ['fire', 'blaze', 'inferno', 'flame', 'burn', 'phoenix', 'fury', 'dragon', 'lava', 'heat', 'hell', 'rage', 'magma', 'ember'],
    icon: 'M11.49 0.73c1.61 2.29 -1.1 15.03 -4.23 6.41C5.01 15.24 1.83 15.59 1.82 11.84c-3.36 3.72 2.05 10.35 4.1 11.43h2.44c-2.15 -1.88 -3.6 -3.66 -3.85 -6.37c2.22 0.44 3.37 0.98 3.81 -2.91c2.85 4.06 4.73 -2.31 6.43 -5.02c-0.08 1.89 -0.16 4.38 1.07 6.09c0.41 0.57 1.56 0.76 2.57 0.74c-0.46 0.75 -2.1 3.25 -0.8 4.18s1.55 -0.02 1.21 0.76c-0.62 0.98 -1.08 1.85 -2.77 2.53h2.63c2.79 -0.88 5.24 -4.3 4.43 -6.35c-1.03 0.87 -2.05 1.45 -2.87 1.38c2.3 -3.38 1.77 -6.84 0.69 -10.38c-0.95 3.39 -1.57 3.87 -2.56 4.67c1.36 -3.22 -4 -10.05 -6.87 -11.87z',
  },
  storm: {
    tag: 'Storm',
    words: ['thunder', 'storm', 'bolt', 'lightning', 'volt', 'shock', 'flash', 'strike', 'spark', 'nova', 'tempest', 'cyclone'],
    icon: 'M17.62 9.89H12V0.75L6.38 14.11h5.62v9.14z',
  },
  frost: {
    tag: 'Frost',
    words: ['ice', 'frost', 'snow', 'winter', 'freeze', 'frozen', 'cold', 'blizzard', 'glacier', 'arctic', 'polar'],
    icon: 'M14.83 0.89L9.9 2.21l1.72 3.18l-2.87 0.77L8.62 2.56L3.77 3.86L2.46 8.75l3.61 0.1L5.3 11.73l-3.18 -1.7L0.81 14.92l3.56 3.56l1.9 -3.07l2.12 2.12l-3.07 1.9l3.59 3.59l4.86 -1.3l-1.71 -3.19l2.88 -0.77l0.11 3.62l4.91 -1.32l1.31 -4.9l-3.62 -0.11L18.42 12.16l3.19 1.71l1.31 -4.89l-3.61 -3.61l-1.9 3.08l-2.09 -2.09l3.07 -1.91zM11.87 5.86l0.54 1l-1.07 3.27l-2.54 -2.3l-0.04 -1.13l3.11 -0.83zm3 0.79l2.26 2.26l-0.61 0.99l-3.37 0.71l0.73 -3.35zm-8.27 2.23l1.11 0.03l2.29 2.56l-3.26 1.04L5.77 11.98l0.83 -3.11zm10.36 2.51l0.99 0.53l-0.83 3.11l-1.12 -0.04l-2.27 -2.53l3.24 -1.08zm-6.53 1.95l-0.69 3.35l-0.92 0.57l-2.29 -2.29l0.57 -0.91zm1.9 0.52l2.55 2.27l0.03 1.1l-3.12 0.84l-0.52 -0.97l1.05 -3.23z',
  },
  venom: {
    tag: 'Venom',
    words: ['venom', 'viper', 'cobra', 'snake', 'toxic', 'poison', 'python', 'scorpion', 'acid', 'mamba'],
    icon: 'M8.52 1.55v2.42h7V1.55zm0.67 3.29c-0.03 0.14 -0.07 0.25 -0.13 0.33c-0.13 0.18 -0.33 0.31 -0.91 0.31c-1.01 0 -1.91 0.27 -2.59 0.75s-1.12 1.19 -1.12 1.99V20c0 1.52 1.23 2.75 2.75 2.75h10.01c1.52 0 2.75 -1.23 2.75 -2.75V8.22c0 -0.8 -0.45 -1.51 -1.11 -1.99s-1.54 -0.76 -2.5 -0.76c-0.78 0 -1.11 -0.16 -1.26 -0.34c-0.07 -0.08 -0.11 -0.17 -0.15 -0.3h-0.9c0.05 0.31 0.16 0.62 0.39 0.88c0.38 0.43 1.01 0.63 1.92 0.63c0.8 0 1.5 0.23 1.99 0.59c0.49 0.35 0.75 0.8 0.75 1.28V20c0 1.05 -0.82 1.87 -1.87 1.87H7.18c-1.05 0 -1.87 -0.82 -1.87 -1.87V8.22c0 -0.48 0.26 -0.92 0.75 -1.28c0.5 -0.35 1.23 -0.59 2.08 -0.59c0.75 0 1.32 -0.24 1.63 -0.68c0.18 -0.26 0.27 -0.54 0.31 -0.83zm3.1 2.13c-1.43 0 -2.35 0.6 -2.97 1.51c-0.58 0.85 -0.86 1.98 -0.9 3.1c1.17 0.6 1.85 1.3 2.06 2.11a2.16 2.16 0 0 1 0.06 0.42c0.42 0.24 1.09 0.4 1.77 0.4c0.61 0 1.22 -0.12 1.69 -0.32a2.32 2.32 0 0 1 0.07 -0.47c0.21 -0.82 0.89 -1.56 2.08 -2.14c-0.04 -1.05 -0.32 -2.18 -0.89 -3.04c-0.62 -0.93 -1.53 -1.56 -2.98 -1.56zM10.88 10.48c0.43 0 0.78 0.35 0.78 0.78s-0.35 0.78 -0.78 0.78c-0.43 0 -0.78 -0.35 -0.78 -0.78c0 -0.43 0.35 -0.78 0.78 -0.78zm2.6 0c0.43 0 0.78 0.35 0.78 0.78s-0.35 0.78 -0.78 0.78s-0.78 -0.35 -0.78 -0.78c0 -0.43 0.35 -0.78 0.78 -0.78zm-1.35 1.57c0.29 0.62 0.53 1.24 0.64 1.86c-0.43 -0.14 -0.86 -0.16 -1.29 0c0.16 -0.62 0.34 -1.24 0.64 -1.86zm-1.74 2.98c-0.1 0.3 -0.25 0.6 -0.43 0.89c0.56 0.37 1.48 0.6 2.38 0.59c0.89 -0.01 1.73 -0.26 2.17 -0.58c-0.17 -0.27 -0.3 -0.55 -0.39 -0.84c-0.56 0.21 -1.19 0.3 -1.82 0.3c-0.68 0 -1.35 -0.1 -1.91 -0.36zm-3.31 0.8c-0.42 0.53 -0.6 1.05 -0.47 1.7c3.23 0.26 7.7 1.5 10.63 2.85c0.43 -0.52 0.59 -1.06 0.47 -1.72c-3.18 -0.32 -7.69 -1.35 -10.62 -2.83zm10.15 0c-0.97 0.49 -2.12 0.93 -3.34 1.32c0.95 0.21 1.89 0.38 2.75 0.5c0.36 -0.05 0.72 -0.09 1.06 -0.11c0.12 -0.65 -0.05 -1.17 -0.47 -1.7zm-9.55 2.7a30.56 30.56 0 0 1 -1.07 0.13c-0.12 0.66 0.04 1.2 0.47 1.72c1 -0.46 2.18 -0.91 3.43 -1.31c-0.98 -0.23 -1.94 -0.42 -2.83 -0.54',
  },
  void: {
    tag: 'Shadow',
    words: ['shadow', 'ghost', 'dark', 'night', 'phantom', 'void', 'reaper', 'soul', 'demon', 'ninja', 'rogue', 'death', 'specter', 'owl', 'owls'],
    icon: 'M12.06 1.5C6.56 4.09 1.98 11.62 0.82 17.24c3.36 0 5.82 1.07 7.6 2.95l0.49 -0.54c-1.32 -1.35 -3.04 -2.46 -5.32 -3.56c1.23 -3.05 3.1 -7.66 5.47 -7.93c0.93 -0.11 1.92 0.46 3.01 2.04c3.39 -5.64 6.61 1.81 8.48 5.89c-2.24 1.21 -3.96 2.32 -5.3 3.69l0.43 0.49c1.75 -1.86 4.2 -3.04 7.63 -3.04C21.93 11.69 17.68 4.24 12.06 1.5m-3.74 11.41c-0.72 0 -1.24 0.3 -1.24 0.78c0 0.59 0.79 1.22 1.76 1.41s1.76 -0.14 1.76 -0.73s-0.79 -1.22 -1.76 -1.41c-0.18 -0.04 -0.36 -0.05 -0.52 -0.05zm7.33 0c-0.17 0 -0.34 0.02 -0.52 0.05c-0.97 0.19 -1.76 0.82 -1.76 1.41s0.79 0.92 1.76 0.73c0.97 -0.19 1.76 -0.82 1.76 -1.41c0 -0.48 -0.52 -0.78 -1.24 -0.78z',
  },
  royal: {
    tag: 'Royal',
    words: ['king', 'royal', 'crown', 'legend', 'queen', 'emperor', 'empire', 'gold', 'golden', 'elite', 'champion', 'titan', 'spartan', 'warrior'],
    icon: 'm19.14 5.6l-1.77 2.45l0.92 2.08l1.63 -1.74l-0.78 -2.78zm4.03 0.59L18.02 11.7L15.66 6.33l-3.52 6.23l-4.08 -6.18l-1.56 5.35L0.84 6.23l1.84 5.98c0.09 -0.02 0.18 -0.03 0.28 -0.03c0.88 0 1.61 0.72 1.61 1.61c0 0.65 -0.39 1.21 -0.95 1.46l0.25 0.81c0.58 1.19 3.37 2.12 8.28 2.21c5.19 0.1 8.35 -0.82 8.9 -2.21h0l0.2 -0.95c-0.79 -0.1 -1.41 -0.78 -1.41 -1.59c0 -0.88 0.72 -1.61 1.61 -1.61c0.16 0 0.32 0.03 0.47 0.07l1.25 -5.8zm-18.36 0.1l0.06 2.64l1.2 1.17l0.45 -1.54l-1.7 -2.27zm7.06 0.14l-1.15 2.41l1.36 2.06l1.17 -2.07l-1.38 -2.4zm9.58 6.37c-0.41 0 -0.73 0.32 -0.73 0.73s0.32 0.73 0.73 0.73s0.73 -0.32 0.73 -0.73s-0.32 -0.73 -0.73 -0.73zM2.96 13.06c-0.41 0 -0.73 0.32 -0.73 0.73s0.32 0.73 0.73 0.73s0.73 -0.32 0.73 -0.73s-0.32 -0.73 -0.73 -0.73zm6.11 0.84c0.88 0 1.61 0.72 1.61 1.61c0 0.88 -0.72 1.61 -1.61 1.61c-0.88 0 -1.61 -0.72 -1.61 -1.61s0.72 -1.61 1.61 -1.61zm6.15 0c0.88 0 1.61 0.72 1.61 1.61c0 0.88 -0.72 1.61 -1.61 1.61c-0.88 0 -1.61 -0.72 -1.61 -1.61s0.72 -1.61 1.61 -1.61m-6.15 0.88c-0.41 0 -0.73 0.32 -0.73 0.73c0 0.41 0.32 0.73 0.73 0.73c0.41 0 0.73 -0.32 0.73 -0.73s-0.32 -0.73 -0.73 -0.73zm6.15 0c-0.41 0 -0.73 0.32 -0.73 0.73c0 0.41 0.32 0.73 0.73 0.73s0.73 -0.32 0.73 -0.73s-0.32 -0.73 -0.73 -0.73z',
  },
  grid: {
    tag: 'Cyber',
    words: ['cyber', 'tech', 'pixel', 'neon', 'glitch', 'digital', 'matrix', 'robo', 'bot', 'byte', 'esports', 'gaming'],
    icon: 'M10.73 1.51v5.35h0.83V1.51h-0.83zm-5.07 0.03c-0.73 0 -1.32 0.59 -1.32 1.32S4.93 4.17 5.65 4.17c0.59 0 1.09 -0.39 1.26 -0.93h2.11v3.62h0.83v-4.45H6.89c-0.18 -0.51 -0.67 -0.87 -1.24 -0.87zm9.06 0c-0.73 0 -1.32 0.59 -1.32 1.32c0 0.57 0.36 1.05 0.86 1.24v2.77h0.83V4.12c0.54 -0.16 0.94 -0.67 0.94 -1.26c0 -0.73 -0.59 -1.32 -1.32 -1.32zM12.47 4.34v2.53h0.83V4.34h-0.83zm8.84 0.19c-0.73 0 -1.32 0.59 -1.32 1.32c0 0.61 0.42 1.13 0.99 1.27v1.29h-4.36v0.83h5.19v-2.17c0.48 -0.2 0.82 -0.67 0.82 -1.22c0 -0.73 -0.59 -1.32 -1.32 -1.32zM1.42 5.8v0.83H4.54v2.61h2.94V8.4h-2.12v-2.61zm6.89 1.9v7.49h7.49v-7.49H8.31zm0.82 0.73h0.83v3.68l1.52 1.52h3.53v0.83H11.13l-0.12 -0.12l-0.5 -0.5c-0.05 0.35 -0.35 0.61 -0.7 0.61c-0.39 0 -0.71 -0.32 -0.71 -0.71c0 -0.36 0.27 -0.66 0.61 -0.7l-0.45 -0.45l-0.12 -0.12V8.43zm2.58 0.01h0.83v2.59h2.46l0 0.83H11.71v-3.42zM2.49 10.19v4.22c-0.54 0.16 -0.93 0.67 -0.93 1.26c0 0.73 0.59 1.32 1.32 1.32s1.32 -0.59 1.32 -1.32c0 -0.57 -0.37 -1.06 -0.87 -1.24v-3.41h4.16v-0.83H2.49zm14.14 0v0.83h2.53v-0.83h-2.53zm4.69 1.03c-0.51 0 -0.95 0.29 -1.17 0.72h-3.51l0 0.83H20.02c0.11 0.62 0.65 1.09 1.3 1.09c0.73 0 1.32 -0.59 1.32 -1.32s-0.59 -1.32 -1.32 -1.32zm-16.36 0.72v0.83h2.53v-0.83zm0.8 1.71v3.95c-0.54 0.16 -0.93 0.67 -0.93 1.26c0 0.73 0.59 1.32 1.32 1.32c0.73 0 1.32 -0.59 1.32 -1.32c0 -0.57 -0.36 -1.06 -0.87 -1.24v-3.14h0.9v-0.83h-1.73zm10.87 0v0.83h2.12v4.47c-0.53 0.17 -0.92 0.67 -0.92 1.26c0 0.73 0.59 1.32 1.32 1.32s1.32 -0.59 1.32 -1.32c0 -0.58 -0.37 -1.07 -0.89 -1.25V13.65h-2.94zM9.02 16.01v2.53h0.83V16.01zm1.71 0v4.06c-0.52 0.18 -0.89 0.67 -0.89 1.24c0 0.73 0.59 1.32 1.32 1.32s1.32 -0.59 1.32 -1.32c0 -0.59 -0.38 -1.08 -0.92 -1.25V16.01zm1.75 0v2.53h0.83l0 -2.53h-0.83zm1.79 0v6.57h0.83V16.01H14.26z',
  },
  beast: {
    tag: 'Beast',
    words: ['wolf', 'hawk', 'falcon', 'raptor', 'panther', 'kraken', 'tiger', 'lion', 'eagle', 'shark', 'beast', 'bull', 'bear', 'claw', 'fang', 'army'],
    icon: 'M8.55 1.06c7.15 0.95 11.94 8.26 10.73 12.1c-1.63 -4.18 -6.73 -8.89 -14.07 -9.19C11.99 4.86 16.66 11.51 16.07 15.46c-0.46 0.05 -0.97 0.04 -1.54 -0.01c-1.94 -3.95 -6.84 -8.08 -13.71 -8.37c6.68 0.89 11.31 7.34 10.89 11.31c-0.73 -0.03 -1.57 -0.16 -2.51 -0.4c0.86 0.38 1.66 0.69 2.41 0.94c-0.5 2.07 -2.59 3.25 -6.79 2.18C11.72 24.19 14.98 22.66 15.41 19.68c2.64 0.06 4.03 -1.17 4.35 -2.95c7.69 -0.93 1.73 -15.12 -11.22 -15.66m6.23 14.91c0.37 0.13 0.73 0.24 1.08 0.33c-0.15 0.37 -0.35 0.7 -0.63 0.99c-0.11 -0.43 -0.26 -0.87 -0.46 -1.32',
  },
};
export function teamFx(name: string): string {
  const words = String(name || '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((w) => w.replace(/s$/, ''));
  for (const w of words)
    for (const [k, fx] of Object.entries(TEAM_FX)) if (fx.words.some((x) => x === w || x === w + 's' || x.replace(/s$/, '') === w)) return k;
  // No theme word: a theme picked from the name itself, so a team always keeps the same one.
  const keys = Object.keys(TEAM_FX);
  const h = [...String(name || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return name ? keys[h % keys.length] : '';
}
export const fxClass = (name: string) => {
  const k = teamFx(name);
  return k ? ` fx fx-${k}` : '';
};

/** Team name with its emblem and a WC badge; `fx` adds the theme tag (leaderboards). */
export function TeamName({ t, fx, size = 22 }: { t: Pick<TeamRef, 'name' | 'wildCard' | 'logoUrl'>; fx?: boolean; size?: number }) {
  const k = fx ? teamFx(t.name) : '';
  return (
    <span className="tn">
      <Avatar name={t.name} logoUrl={t.logoUrl} size={size} />
      <span>{t.name}</span>
      {t.wildCard ? (
        <>
          {' '}
          <span className="badge b-wc">WC</span>
        </>
      ) : null}
      {k ? (
        <>
          {' '}
          <span className={`fxtag fx-${k}`} title={`${TEAM_FX[k].tag} team`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={TEAM_FX[k].icon} />
            </svg>
            <b>{TEAM_FX[k].tag}</b>
          </span>
        </>
      ) : null}
    </span>
  );
}

export const Booyah = () => <img className="boo-ic" src="/booyah.png" alt="Booyahs" title="Booyahs" />;

/** The groups a stage ranks (a paired stage's lobbies are only rooms). */
export const unitsOf = (st: CStage) => st.groups.filter((g) => g.kind !== 'lobby');
/** A group's games: a pool of a paired stage plays in the lobbies its teams share. */
export const gamesOf = (st: CStage, g: CGroup) =>
  g.kind === 'pool'
    ? st.groups.filter((x) => x.kind === 'lobby' && x.teams.some((t) => g.teams.some((y) => y.id === t.id))).flatMap((x) => x.matches)
    : g.matches;
/** Grand Final ranking: one group → its table; several groups → every finalist ranked together on total points. */
export function finalRows(st: CStage): StandingRow[] {
  const u = unitsOf(st);
  if (u.length === 1) return u[0].standings;
  return u
    .flatMap((g) => g.standings)
    .slice()
    .sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0) || b.points - a.points || b.booyahs - a.booyahs || b.placePts - a.placePts || b.kills - a.kills)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Points of one team match by match (opened by clicking the team on a leaderboard). */
function MatchBreakdown({ st, g, teamId, cols }: { st: CStage; g: CGroup; teamId: string; cols: number }) {
  const done = gamesOf(st, g).filter((m) => m.resultStatus === 'APPROVED' && m.results.length);
  if (st.kind === 'cs')
    return (
      <tr className="lb-detail">
        <td colSpan={cols}>
          {done.length ? (
            <table className="mini">
              <thead>
                <tr>
                  <th>Game</th>
                  <th>Rounds</th>
                  <th>Kills</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {done.map((m) => {
                  const r = m.results.find((x) => x.teamId === teamId);
                  const o = m.results.find((x) => x.teamId !== teamId);
                  const won = (r?.rounds ?? 0) > (o?.rounds ?? 0);
                  return (
                    <tr key={m.id} className={won ? 'boo' : undefined}>
                      <td>Game {m.no}</td>
                      <td>
                        {r?.rounds ?? 0}–{o?.rounds ?? 0}
                      </td>
                      <td>{r?.kills ?? 0}</td>
                      <td>
                        <b>{won ? 'Won' : 'Lost'}</b>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <span className="muted small">No games played yet.</span>
          )}
        </td>
      </tr>
    );
  if (!done.length)
    return (
      <tr className="lb-detail">
        <td colSpan={cols}>
          <span className="muted small">No approved matches yet.</span>
        </td>
      </tr>
    );
  return (
    <tr className="lb-detail">
      <td colSpan={cols}>
        <table className="mini">
          <thead>
            <tr>
              <th>Match</th>
              <th>Map</th>
              <th>Position</th>
              <th>Pos pts</th>
              <th>Kills</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {done.map((m) => {
              const r = m.results.find((x) => x.teamId === teamId);
              if (!r)
                return (
                  <tr key={m.id}>
                    <td>M{m.no}</td>
                    <td>{m.map}</td>
                    <td colSpan={4} className="muted">
                      Not in this match
                    </td>
                  </tr>
                );
              if (r.noShow)
                return (
                  <tr key={m.id}>
                    <td>M{m.no}</td>
                    <td>{m.map}</td>
                    <td className="ns">No-show</td>
                    <td>0</td>
                    <td>0</td>
                    <td>
                      <b>0</b>
                    </td>
                  </tr>
                );
              const pp = r.place ? (PLACEMENT_POINTS[r.place - 1] ?? 0) : 0;
              return (
                <tr key={m.id} className={r.place === 1 ? 'boo' : undefined}>
                  <td>M{m.no}</td>
                  <td>{m.map}</td>
                  <td>
                    #{r.place}
                    {r.place === 1 ? ' · Booyah' : ''}
                  </td>
                  <td>{pp}</td>
                  <td>{r.kills}</td>
                  <td>
                    <b>{pp + r.kills}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </td>
    </tr>
  );
}

/** Which team rows are open (click a team to see its points per match). */
function useOpen() {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return { open, toggle };
}

function LbRow({
  st,
  g,
  r,
  rank,
  cls,
  group,
  open,
  toggle,
}: {
  st: CStage;
  g: CGroup;
  r: StandingRow;
  rank: number;
  cls: string;
  group?: string;
  open: boolean;
  toggle: () => void;
}) {
  const cs = st.kind === 'cs';
  const cols = (group !== undefined ? 1 : 0) + (cs ? 5 : 6);
  return (
    <>
      <tr className={`lb-row ${cls}${open ? ' open' : ''}${fxClass(r.team.name)}`} onClick={toggle} title="Show points for each match">
        <td className="rk">{rank}</td>
        <td>
          <span className="lb-caret">{open ? '▾' : '▸'}</span> <TeamName t={r.team} fx />
        </td>
        {group !== undefined ? <td>{group}</td> : null}
        {cs ? (
          <>
            <td>{r.wins ?? 0}</td>
            <td>
              {r.rounds ?? 0}–{r.roundsLost ?? 0}
            </td>
            <td className="pts">
              <b>{r.kills}</b>
            </td>
          </>
        ) : (
          <>
            <td>{r.booyahs}</td>
            <td>{r.placePts}</td>
            <td>{r.kills}</td>
            <td className="pts">
              <b>{r.points}</b>
            </td>
          </>
        )}
      </tr>
      {open ? <MatchBreakdown st={st} g={g} teamId={r.teamId} cols={cols} /> : null}
    </>
  );
}

const Head = ({ cs, group }: { cs: boolean; group?: boolean }) => (
  <thead>
    <tr>
      <th>#</th>
      <th>Team</th>
      {group ? <th>Group</th> : null}
      {cs ? (
        <>
          <th>Games won</th>
          <th>Rounds</th>
          <th>Kills</th>
        </>
      ) : (
        <>
          <th title="Booyahs">
            <Booyah />
          </th>
          <th>Pos pts</th>
          <th>Kills</th>
          <th>Total</th>
        </>
      )}
    </tr>
  </thead>
);

/** Row highlight: qualifying teams (Top N while the stage runs, the real qualifiers once done); the final's podium. */
function rowClass(st: CStage, r: StandingRow, q: Set<string>) {
  if (st.final) return st.status === 'done' && r.rank <= 3 ? `podium p${r.rank}` : '';
  if (st.status === 'done') return q.has(r.teamId) ? 'q' : '';
  return r.rank <= (st.kind === 'cs' ? 1 : (st.topN ?? 0)) ? 'q' : '';
}

export function StandingsTable({ st, g }: { st: CStage; g: CGroup }) {
  const { open, toggle } = useOpen();
  if (g.kind === 'lobby') return null;
  const q = new Set(st.qualified.map((x) => x.id));
  const ms = gamesOf(st, g);
  const done = ms.filter((m) => m.resultStatus === 'APPROVED').length;
  const waiting = ms.filter((m) => m.resultStatus === 'SUBMITTED').length;
  const cs = st.kind === 'cs';
  return (
    <div className="card lb">
      <div className="row between">
        <h3>{g.name}</h3>
        <span className="muted small">
          {done}/{ms.length} {cs ? 'games' : 'matches'}
          {cs ? ` · best of ${st.bestOf ?? 1}` : ''}
          {waiting ? ` · ${waiting} result${waiting > 1 ? 's' : ''} being checked` : ''}
        </span>
      </div>
      <div className="tw">
        <table className={cs ? undefined : 'm-std'}>
          <Head cs={cs} />
          <tbody>
            {g.standings.map((r) => (
              <LbRow key={r.teamId} st={st} g={g} r={r} rank={r.rank} cls={rowClass(st, r, q)} open={open.has(r.teamId)} toggle={() => toggle(r.teamId)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Every team in the stage ranked together (points, then the tie-breakers). */
export function OverallTable({ st }: { st: CStage }) {
  const { open, toggle } = useOpen();
  const cs = st.kind === 'cs';
  const rows = unitsOf(st)
    .flatMap((g) => g.standings.map((r) => ({ r, g })))
    .sort(
      (a, b) =>
        (b.r.wins ?? 0) - (a.r.wins ?? 0) || b.r.points - a.r.points || b.r.booyahs - a.r.booyahs || b.r.placePts - a.r.placePts || b.r.kills - a.r.kills,
    );
  return (
    <div className="card lb">
      <div className="tw">
        <table>
          <Head cs={cs} group />
          <tbody>
            {rows.map(({ r, g }, i) => (
              <LbRow key={r.teamId} st={st} g={g} r={r} rank={i + 1} cls="" group={g.name} open={open.has(r.teamId)} toggle={() => toggle(r.teamId)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Champion Rush state of the Grand Final (shown above the tables). */
export function RushNotice({ st }: { st: CStage }) {
  const g = st.final ? unitsOf(st).find((x) => x.rush) : undefined;
  if (!g?.rush) return null;
  const name = (id: string) => g.teams.find((t) => t.id === id)?.name ?? '';
  return (
    <div className="notice" style={{ marginBottom: 12 }}>
      <b>Champion Rush · target {g.rush.target} points.</b>{' '}
      {g.rush.champion
        ? `${name(g.rush.champion)} won a Booyah on match point in Match ${g.rush.wonIn} and is the champion.`
        : g.rush.matchPoint.length
          ? `On match point: ${g.rush.matchPoint.map(name).join(', ')}. The first of them to win a Booyah is the champion.`
          : 'No team has reached the target yet.'}
    </div>
  );
}

interface PlayerRow {
  rank: number;
  name: string;
  team: string;
  matches: number;
  kills: number;
  best: number;
  sub: boolean;
}
export function PlayerBoard({ slug }: { slug: string }) {
  const [rows, setRows] = useState<PlayerRow[] | null>(null);
  useEffect(() => {
    api<PlayerRow[]>(`/tournaments/${slug}/players`).then(setRows, () => setRows([]));
  }, [slug]);
  if (!rows) return <p className="muted">Loading…</p>;
  if (!rows.length) return <p className="muted">Player kills appear here once results come from screenshots with player names.</p>;
  return (
    <div className="card lb">
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>In Game Name</th>
              <th>Team</th>
              <th>Matches</th>
              <th>Best</th>
              <th>Elims</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((r) => (
              <tr key={`${r.team}:${r.name}`}>
                <td className="rk">{r.rank}</td>
                <td>
                  {r.name}
                  {r.sub ? <span className="muted small"> (sub)</span> : null}
                </td>
                <td>{r.team}</td>
                <td>{r.matches}</td>
                <td>{r.best}</td>
                <td>
                  <b>{r.kills}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Champion({ st }: { st: CStage }) {
  if (!st.final || st.status !== 'done') return null;
  const r = finalRows(st);
  if (!r[0]) return null;
  return (
    <>
      <div className="champion">
        <span className="muted">🏆 Champion</span>
        <b>{r[0].team.name}</b>
        <span>
          {r[0].wins !== undefined ? `won the final ${r[0].wins}–${r[1]?.wins ?? 0}` : `${r[0].points} points`}
          {r[1] ? ` · 2nd ${r[1].team.name}` : ''}
          {r[0].wins === undefined && r[2] ? ` · 3rd ${r[2].team.name}` : ''}
        </span>
      </div>
      <br />
    </>
  );
}

/** staff: also the UID and whether the read name was checked (admin dashboard). */
export function MatchResultTable({ m, staff = false }: { m: CMatch; staff?: boolean }) {
  if (m.results.some((r) => r.rounds != null))
    return (
      <div className="tw">
        <table>
          <thead>
            <tr>
              <th>Team</th>
              <th>Rounds won</th>
              <th>Kills</th>
            </tr>
          </thead>
          <tbody>
            {m.results.map((r) => (
              <tr key={r.teamId} className={r.rounds === 4 ? 'q' : undefined}>
                <td>
                  {r.team.name} {r.rounds === 4 ? '🏆' : null}
                </td>
                <td>
                  <b>{r.rounds}</b>
                </td>
                <td>{r.kills}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div className="tw">
      <table className="res-table">
        <thead>
          <tr>
            <th>Pos</th>
            <th>Team</th>
            <th>In Game Name</th>
            {staff ? <th>UID</th> : null}
            <th>Elims</th>
            {staff ? <th>Check</th> : null}
            <th>Team kills</th>
            <th>Pos pts</th>
            <th>Total</th>
          </tr>
        </thead>
        {m.results.map((r) => {
          const ps = r.players.length ? r.players : [null];
          return (
            <tbody key={r.teamId} className="res-grp">
              {ps.map((p, i) => (
                <tr key={i} className={r.place === 1 ? 'q' : undefined}>
                  {i === 0 ? (
                    <>
                      <td className="rk" rowSpan={ps.length}>
                        {r.noShow ? 'No-show' : r.place}
                      </td>
                      <td rowSpan={ps.length}>
                        <TeamName t={r.team} />
                      </td>
                    </>
                  ) : null}
                  <td>{p ? p.name + (p.sub ? ' (sub)' : '') : <span className="muted">—</span>}</td>
                  {staff ? <td className="small">{p?.uid ?? ''}</td> : null}
                  <td className="num">{p ? p.kills : ''}</td>
                  {staff ? (
                    <td>
                      {!p ? '' : p.sub ? <span className="badge b-warn">substitute</span> : p.verified === false ? <span className="badge b-warn">not checked</span> : '✅'}
                    </td>
                  ) : null}
                  {i === 0 ? (
                    <>
                      <td className="num" rowSpan={ps.length}>
                        {r.noShow ? 0 : r.kills}
                      </td>
                      <td className="num" rowSpan={ps.length}>
                        {r.noShow ? 0 : r.points - r.kills}
                      </td>
                      <td className="num pts" rowSpan={ps.length}>
                        <b>{r.points}</b>
                      </td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

export const resultLabel = (m: CMatch) => RESULT_LABEL[m.resultStatus];
