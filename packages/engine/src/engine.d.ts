// Types for engine.cjs. The functions the new API uses are typed exactly;
// the rest are typed loosely until each feature moves over (see docs/migration-progress.md).

export interface PlayerInput {
  /** In Game Name */
  name: string;
  mobile: string;
  email?: string;
  /** Free Fire UID */
  uid: string;
}

export interface TeamInput {
  name: string;
  players: PlayerInput[];
  subs?: PlayerInput[];
}

export interface ExistingPlayer {
  name: string;
  uid: string;
  mobile: string;
}

export interface StagePlan {
  index: number;
  name: string;
  final: boolean;
  entering: number;
  wcJoin: number;
  sizes: number[];
  topN: number | null;
  advancing: number | null;
  fill?: number;
  matches: number;
}

type Loose = (...args: any[]) => any;

export declare const GROUP_SIZE: number;
export declare const FINAL_TEAMS: number;
export declare const MERGE_MAX: number;
export declare const STAGE1_TOP: number;
export declare const LATER_TOP: number;
export declare const MATCHES: number;
export declare const FINAL_MATCHES: number;
export declare const PLACEMENT_POINTS: readonly number[];
export declare const POINTS_PER_KILL: number;
export declare const MAX_SUBS: number;
export declare const CS_ROUNDS: number;
export declare const TEMPLATES: Record<string, any>;

/** Balanced group sizes, never above 12. */
export declare function distribute(total: number): number[];
export declare function planStages(teams: number, wildCards: number, opts?: { top1?: number; topN?: number; matches?: number; finalMatches?: number }): StagePlan[];
/** Total slots must be a multiple of 12 and at least 24. */
export declare function slotsOk(n: number): boolean;
export declare function checkPlan(stages: StagePlan[], skip?: number): string[];
/** Returns plain-English problems; an empty list means the team is valid. */
export declare function validateTeam(team: TeamInput, existingPlayers: ExistingPlayer[], existingTeamNames: string[]): string[];
export declare function isBlankPlayer(p: Partial<PlayerInput> | null | undefined): boolean;
export declare function foldName(name: string): string;

export declare const qualifyRule: Loose;
export declare const planPath: Loose;
export declare const checkPath: Loose;
export declare const suggestPath: Loose;
export declare const spreadPath: Loose;
export declare const defaultWcStage: Loose;
export declare const defaultStageName: Loose;
export declare const cleanStageName: Loose;
export declare const matchPoints: Loose;
export declare const standings: Loose;
export declare const snakeAllocate: Loose;
export declare const sequentialAllocate: Loose;
export declare const shuffle: Loose;
export declare const validateOcrResult: Loose;
export declare const playerStandings: Loose;
export declare const plainName: Loose;
export declare const teamTag: Loose;
export declare const matchName: Loose;
export declare const matchReadings: Loose;
export declare const editRatio: Loose;
export declare const teamMatch: Loose;
export declare const assignTeams: Loose;
export declare const nameMatches: Loose;
export declare const sameNames: Loose;
export declare const templateCounts: Loose;
export declare const unitShape: Loose;
export declare const tplPlan: Loose;
export declare const checkTemplate: Loose;
export declare const pairLobbies: Loose;
export declare const tierAllocate: Loose;
export declare const pairsAllocate: Loose;
export declare const qualifyFromUnits: Loose;
export declare const csGame: Loose;
export declare const csTie: Loose;
export declare const csRows: Loose;
