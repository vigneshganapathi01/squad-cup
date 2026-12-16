// Shapes returned by the API's competition endpoints (apps/api/src/competition).
export interface TeamRef {
  id: string;
  code: string;
  name: string;
  logoUrl: string | null;
  wildCard: boolean;
}
export interface StandingRow {
  teamId: string;
  team: TeamRef;
  rank: number;
  points: number;
  kills: number;
  booyahs: number;
  placePts: number;
  played: number;
  noShows: number;
  /** ClashSquad pairs: games won and rounds. */
  wins?: number;
  rounds?: number;
  roundsLost?: number;
}
export interface ResultPlayer {
  name: string;
  slot: number | null;
  sub: boolean;
  kills: number;
  uid?: string | null;
  ocrText?: string | null;
  ocrConfidence?: number | null;
  verified?: boolean;
}
export interface MatchResultRow {
  teamId: string;
  team: TeamRef;
  place: number | null;
  kills: number;
  rounds?: number | null;
  noShow: boolean;
  points: number;
  source: string;
  players: ResultPlayer[];
}
export type MatchStatus = 'SCHEDULED' | 'CHECKIN' | 'LIVE' | 'DONE' | 'SKIPPED';
export type ResultStatus = 'NONE' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'SKIPPED';
export interface CMatch {
  id: string;
  no: number;
  map: string | null;
  status: MatchStatus;
  resultStatus: ResultStatus;
  scheduledAt: string | null;
  /** Set while the match is cancelled. */
  cancelReason?: string | null;
  /** Staff only: ids of the result screenshots. */
  shots?: string[];
  room?: { roomId: string; roomPassword: string; releasedAt: string | null } | null;
  checkins?: string[];
  results: MatchResultRow[];
}
/** group: normal 12-team group · pool: group of a paired stage (plays in lobbies) · lobby: room two pools share · pair: ClashSquad pair. */
export type GroupKind = 'group' | 'pool' | 'lobby' | 'pair';
export interface CGroup {
  id: string;
  label: string;
  kind: GroupKind;
  name: string;
  teams: TeamRef[];
  standings: StandingRow[];
  rush: { champion: string | null; wonIn: number | null; target: number; matchPoint: string[] } | null;
  matches: CMatch[];
}
export interface CStage {
  id: string;
  order: number;
  name: string;
  final: boolean;
  kind: 'br' | 'paired' | 'cs';
  tpl: string | null;
  bestOf: number | null;
  unitSize: number | null;
  status: 'draft' | 'published' | 'done';
  matchesPerGroup: number;
  wildCardsJoining: number;
  topN: number | null;
  toNext: number | null;
  qualified: TeamRef[];
  wcTray: TeamRef[];
  groups: CGroup[];
}
export interface CPlanRow {
  index: number;
  name: string;
  final: boolean;
  entering: number;
  wcJoin: number;
  sizes: number[];
  topN: number | null;
  extra: number;
  advancing: number | null;
  matches: number;
  // Template rows only:
  key?: string;
  kind?: 'br' | 'paired' | 'cs';
  path?: 'main' | 'underdog' | 'wc';
  entry?: 'slots' | 'wc' | null;
  from?: string[];
  units?: number;
  unitSize?: number;
  lobbies?: number;
  bestOf?: number | null;
  mode?: string | null;
  rushTarget?: number | null;
  wcIn?: number;
  inQ?: number;
}
export interface Competition {
  tournament: { id: string; slug: string; name: string; status: string };
  format: { path: number[]; wcStage: number; matches?: number[]; names?: string[]; finalMode: 'normal' | 'rush'; rushTarget: number; maps?: string[]; gapMinutes?: number; firstTime?: string;
    template: string | null; templateLabel: string | null; tplCounts?: Record<string, { total?: number; qualified?: number | null }> };
  plan: CPlanRow[];
  stages: CStage[];
  approvedSlotTeams?: number;
  wildCardsWaiting?: number;
}

export const PLACEMENT_POINTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0];
export const matchPoints = (place: number | null, kills: number) => (place ? PLACEMENT_POINTS[place - 1] ?? 0 : 0) + Math.max(0, kills | 0);

export const STATUS_LABEL: Record<MatchStatus, string> = { SCHEDULED: 'Scheduled', CHECKIN: 'Check-in', LIVE: 'Live', DONE: 'Played', SKIPPED: 'Not needed' };
export const RESULT_LABEL: Record<ResultStatus, string> = { NONE: 'No result', SUBMITTED: 'Waiting for approval', APPROVED: 'Published', REJECTED: 'Sent back', SKIPPED: 'Not needed' };

/** "Live", "Cancelled", … */
export const statusText = (m: { status: MatchStatus; cancelReason?: string | null }) => (m.cancelReason ? 'Cancelled' : STATUS_LABEL[m.status]);

/** "27 Dec, 6:40 PM" in India time. */
export const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Time TBA';

/** Roadmap templates (engine TEMPLATES) and quick presets (old site FORMATS). */
export const TEMPLATES = [
  { key: 'rbz', label: 'RBZ Streamers Battle' },
  { key: 'winter', label: 'The Final Winter War' },
  { key: 'tvk', label: 'TVK Makkal Champ' },
] as const;
export const PRESETS = [
  { key: 'standard', label: 'Standard', note: 'about Top 8, then Top 6 · 6 matches · final 12' },
  { key: 'quick', label: 'Quick', note: 'about Top 6, then Top 4 · 4 matches · final 8' },
  { key: 'long', label: 'Long', note: 'about Top 9, then Top 8 · 8 matches · final 12' },
  { key: 'rush', label: 'Champion Rush final', note: 'about Top 8, then Top 6 · 6 matches · Rush final' },
] as const;
export const LANE: Record<string, string> = { main: 'Main', underdog: 'Underdog', wc: 'Wild Card' };
/** Points cell: ClashSquad pairs show wins. */
export const scoreOf = (r: StandingRow) => (r.wins !== undefined ? `${r.wins} W` : String(r.points));
