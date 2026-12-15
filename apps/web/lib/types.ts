export type TeamStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WAITLIST' | 'WITHDRAWN';

export interface TournamentInfo {
  id: string;
  slug: string;
  name: string;
  organiser: string | null;
  status: string;
  capacity: number;
  wildcardSlots: number;
  regOpen: boolean;
  regOpensAt: string | null;
  regClosesAt: string | null;
  startsAt: string | null;
  prizePool: string | null;
  rules: string | null;
  /** The admin's Rules page lists; empty = the standard rules. */
  rulesMatch: string[];
  rulesFair: string[];
  logoUrl: string | null;
  sponsors: Array<{ id: string; name: string; logoUrl: string | null; linkUrl: string | null }>;
  /** At least one stage is published. */
  started: boolean;
  slotsFilled: number;
  waitlist: number;
  game: { id: string; name: string; teamSize: number; maxSubs: number; uidLabel: string };
}

export interface PublicTeam {
  code: string;
  name: string;
  slotNo: number | null;
  status: TeamStatus;
}

export interface Member {
  slot: number;
  isCaptain: boolean;
  isSub: boolean;
  ign: string;
  gameUid: string;
  mobile: string;
  email: string | null;
}

export interface AdminTeam {
  id: string;
  code: string;
  name: string;
  entry: 'SLOT' | 'WILDCARD';
  status: TeamStatus;
  slotNo: number | null;
  source: string;
  loginEmail: string;
  waOptIn: boolean;
  hasPassword: boolean;
  createdAt: string;
  members: Member[];
}

export interface RegisterResult {
  id: string;
  code: string;
  name: string;
  entry: 'SLOT' | 'WILDCARD';
  status: TeamStatus;
  slotNo: number | null;
  emailTo: string;
}

export const STATUS_LABEL: Record<TeamStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WAITLIST: 'Waitlist',
  WITHDRAWN: 'Withdrawn',
};
