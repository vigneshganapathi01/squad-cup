// Small helpers that rebuild the demo site's markup in React (same classes as squad-cup-demo-site/app.js).
import * as E from '@justice/engine';
import type { ReactNode } from 'react';
import type { TeamStatus } from './types';
import { mediaSrc } from './api';
import { IC } from './icons';

export const Svg = ({ d, className }: { d: string; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const Icon = ({ name }: { name: keyof typeof IC }) => <Svg d={IC[name]} />;

export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';
export const fmtTime = (d: string | Date) =>
  new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();

// Team emblem: an icon picked from a word in the name (art/team-icons.svg, game-icons.net CC BY 3.0), else an A–Z badge.
const COLORS = ['#ff7a1a', '#5b8cff', '#2fbf71', '#ef5350', '#f2b230', '#b86bff', '#18b7c9', '#ff5fa2'];
const TEAM_ICONS = ['thunder', 'blaze', 'cobra', 'storm', 'ghost', 'rider', 'titan', 'wolf', 'venom', 'hawk', 'viper', 'joker', 'shadow', 'phoenix', 'raptor', 'falcon', 'rogue', 'inferno', 'fury', 'spartan', 'kraken', 'nova', 'reaper', 'panther', 'sniper', 'dragon', 'bullet', 'ninja', 'legend', 'alpha', 'warriors'];
function teamIcon(name: string) {
  const words = name.toLowerCase().split(/\s+/).map((w) => w.replace(/s$/, ''));
  for (const w of words) {
    const k = TEAM_ICONS.find((i) => i === w || i === w + 's');
    if (k) return k;
  }
  return null;
}
/** The team's own logo when it has one, else the emblem. */
export function Avatar({ name, logoUrl, size = 22 }: { name: string; logoUrl?: string | null; size?: number }) {
  if (logoUrl)
    return (
      <span className="av av-logo" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaSrc(logoUrl)} alt="" loading="lazy" />
      </span>
    );
  const ini = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const c = COLORS[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
  const ic = teamIcon(name);
  const box = { width: size, height: size, background: c, ['--tc' as string]: c };
  if (ic)
    return (
      <span className="av av-ic" role="img" aria-label={ini} style={{ ...box, color: c }}>
        <svg viewBox="0 0 512 512" aria-hidden="true">
          <use href={`/art/team-icons.svg#ti-${ic}`} />
        </svg>
      </span>
    );
  const letter = (name.toUpperCase().match(/[A-Z]/) ?? ['?'])[0];
  return (
    <span className="av av-letter" role="img" aria-label={ini} style={{ ...box, fontSize: Math.round(size * 0.66) }}>
      <b>{letter}</b>
    </span>
  );
}

const BADGE: Record<TeamStatus, string> = { PENDING: 'b-warn', APPROVED: 'b-ok', REJECTED: 'b-bad', WAITLIST: 'b-warn', WITHDRAWN: 'b-bad' };
export const StatusBadge = ({ status }: { status: TeamStatus }) => <span className={`badge ${BADGE[status]}`}>{status.toLowerCase()}</span>;

/** Red "Please fix" box, as on the demo's forms. */
export function Errors({ title, message, errors }: { title?: string; message: string; errors?: string[] }) {
  return (
    <div className="errors" role="alert">
      {errors?.length ? (
        <>
          <b>{title ?? message}</b>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </>
      ) : (
        message
      )}
    </div>
  );
}

export const Notice = ({ children, style }: { children: ReactNode; style?: React.CSSProperties }) => (
  <div className="notice" style={style}>
    {children}
  </div>
);

/** "Groups of 12: 252 → 168 → … teams" and the stage cards, from the shared engine. */
export interface PlanStage {
  name: string;
  final: boolean;
  wcJoin: number;
  sizes: number[];
  entering: number;
}
export function tournamentPlan(slots: number, wildCards: number): { path: number[]; stages: PlanStage[] } {
  try {
    const b = (E.suggestPath as (s: number, w: number) => { path: number[]; wcStage: number })(slots, wildCards);
    const stages = (E.planPath as (s: number, w: number, p: number[], wc: number) => PlanStage[])(slots, wildCards, b.path, b.wcStage);
    return { path: [slots, ...b.path], stages };
  } catch {
    return { path: [slots], stages: [] };
  }
}
