import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as E from '@justice/engine';
import { checkCapacity, checkPlaces } from '../tournaments/tournaments.service';
import { mediaPath } from '../common/media-path';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { can, Principal } from '../auth/principal';

/**
 * Stages, groups, matches, rooms, results and standings: the old site's app.js rules
 * (buildStage, makeMatches, publishStage, qualifyStage, rowsOf, rushState) on the database.
 *
 * Bracket settings live in tournaments.format_config:
 *   { path?: number[], wcStage?: number, matches?: number[], names?: string[], finalMode?: 'normal'|'rush', rushTarget?: number, mapPool?: string[] }
 * With no path, the engine suggests one from the slots and Wild Card places (same as the old site).
 */

export interface FormatConfig {
  path?: number[];
  wcStage?: number;
  matches?: number[];
  names?: string[];
  finalMode?: 'normal' | 'rush';
  rushTarget?: number;
  maps?: string[];
  /** Minutes between matches of one group, and the first match time (HH:MM, IST). */
  gapMinutes?: number;
  firstTime?: string;
  /** Roadmap template (rbz | winter | tvk); null = the normal bracket above. */
  template?: string | null;
  /** Template numbers set by the admin: { stageKey: { total, qualified } }. */
  tplCounts?: Record<string, { total?: number; qualified?: number | null }>;
}

/** Old site FORMATS: quick bracket presets (Top N per group, matches per stage, final). */
export const PRESETS = {
  standard: { label: 'Standard', stage1Top: 8, laterTop: 6, matches: 6, finalMatches: 12, finalMode: 'normal' },
  quick: { label: 'Quick', stage1Top: 6, laterTop: 4, matches: 4, finalMatches: 8, finalMode: 'normal' },
  long: { label: 'Long', stage1Top: 9, laterTop: 8, matches: 8, finalMatches: 12, finalMode: 'normal' },
  rush: { label: 'Champion Rush final', stage1Top: 8, laterTop: 6, matches: 6, finalMatches: 12, finalMode: 'rush' },
} as const;
export type Preset = keyof typeof PRESETS;

/** Extra stage settings kept in stages.config. */
interface StageCfg {
  toNext?: number | null;
  extra?: number;
  wcTray?: string[];
  mode?: string;
  qualified?: string[];
  qualifiedBy?: string[][];
  tpl?: string;
  kind?: 'br' | 'paired' | 'cs';
  unitSize?: number;
  bestOf?: number | null;
  /** Paired stages: lobby group id → the two pool group ids that play in it. */
  lobbies?: Record<string, string[]>;
}
const cfgOf = (s: { config: unknown }) => ((s.config ?? {}) as StageCfg);

export interface PlanRow {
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
  path?: string;
  entry?: 'slots' | 'wc' | null;
  from?: string[];
  units?: number;
  unitSize?: number;
  lobbies?: number;
  bestOf?: number | null;
  seed?: string;
  pairs?: number[][] | null;
  labels?: string[] | null;
  mode?: string | null;
  rushTarget?: number | null;
  wcIn?: number;
  shapeError?: string | null;
}

type Seed = 'sequential' | 'seeded' | 'random';
export interface ResultRow {
  teamId: string;
  place?: number | null;
  kills?: number;
  noShow?: boolean;
  /** ClashSquad: rounds won in this game. */
  rounds?: number;
  players?: Array<{ memberId?: string | null; slot?: number; subName?: string | null; kills: number; ocrText?: string | null; ocrConfidence?: number | null; verified?: boolean }>;
}
type EngineResult = Record<string, { place: number; kills: number; noShow?: boolean; rounds?: number; players?: unknown[] }>;
type Row = { teamId: string; rank: number; points: number; kills: number; booyahs: number; placePts: number; played: number; noShows: number; wins?: number; rounds?: number; roundsLost?: number };

const MAPS = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'Nexterra', 'Bermuda Remastered'];
const IST = '+05:30';
/** Group 1, 2 … 10 in number order ('Final' last). */
const byLabel = (a: { label: string }, b: { label: string }) =>
  (Number(a.label) || 999) - (Number(b.label) || 999) || a.label.localeCompare(b.label, 'en', { numeric: true });
/** Display name of a group from its label (old site gName). */
export function groupName(label: string, stageName: string, kind?: string): string {
  if (label === 'Final') return kind === 'cs' ? stageName : 'Final';
  if (/^[A-Z]$/.test(label) || /^\d+$/.test(label)) return `Group ${label}`;
  const tier = /^T(\d+)$/.exec(label);
  return tier ? `Tier ${tier[1]}` : label;
}
/** Template group labels (A, B, C · Phase 1 · T1 · A vs B); more groups continue the pattern (old site tplLabel). */
function tplLabel(labels: string[] | null | undefined, gi: number): string | null {
  if (!labels) return null;
  if (labels[gi]) return labels[gi];
  const f = labels[0];
  return /^[A-Z]$/.test(f) ? String.fromCharCode(65 + gi) : /^(.*?)(\d+)$/.test(f) ? f.replace(/\d+$/, String(gi + 1)) : `Group ${gi + 1}`;
}

@Injectable()
export class CompetitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ---------------------------------------------------------------- plan

  config(t: { formatConfig: unknown }): FormatConfig {
    const c = (t.formatConfig ?? {}) as FormatConfig;
    return typeof c === 'object' && c ? c : {};
  }

  /** The bracket for these settings (path, Wild Card stage). Same as the old site's bracket(). */
  bracket(t: { capacity: number; wildcardSlots: number; formatConfig: unknown }) {
    const c = this.config(t);
    if (Array.isArray(c.path) && c.path.length) return { path: c.path.map(Number), wcStage: Number(c.wcStage) || 0 };
    return E.suggestPath(t.capacity, t.wildcardSlots) as { path: number[]; wcStage: number };
  }

  /** The roadmap template in use, or null. */
  template(t: { formatConfig: unknown }) {
    const k = this.config(t).template;
    return k ? ((E.TEMPLATES as Record<string, { key: string; label: string; stages: Array<{ key: string; name: string }> }>)[k] ?? null) : null;
  }

  /** Champion Rush: on for the final (template rule, or the admin's choice), with its target points. */
  rushRule(t: { formatConfig: unknown; capacity: number; wildcardSlots: number }) {
    const c = this.config(t);
    if (this.template(t)) {
      const last = this.plan(t).slice(-1)[0];
      return { on: last?.mode === 'rush', target: Math.max(1, Number(last?.rushTarget) || 80) };
    }
    return { on: c.finalMode === 'rush', target: Math.max(1, Number(c.rushTarget) || 80) };
  }

  plan(t: { capacity: number; wildcardSlots: number; formatConfig: unknown }): PlanRow[] {
    const c = this.config(t);
    const tpl = this.template(t);
    if (tpl) return E.tplPlan(tpl, c.tplCounts ?? {}) as PlanRow[];
    const b = this.bracket(t);
    return E.planPath(t.capacity, t.wildcardSlots, b.path, b.wcStage, { matchesList: c.matches ?? [], names: c.names ?? [] }) as PlanRow[];
  }

  checkFormat(t: { capacity: number; wildcardSlots: number }, c: FormatConfig, lockedUpTo: number): string[] {
    if (!c.path) return [];
    return E.checkPath(t.capacity, t.wildcardSlots, c.path, c.wcStage ?? 0, lockedUpTo, c.names ?? []) as string[];
  }

  /** Bracket settings. capacity / wildcardSlots can be saved with them, so the team counts and the places always agree. */
  async setFormat(p: Principal, tournamentId: string, input: FormatConfig & { preset?: Preset; capacity?: number; wildcardSlots?: number }) {
    this.need(p, 'tournament.manage', tournamentId);
    const saved = await this.prisma.tournament.findUnique({ where: { id: tournamentId }, include: { game: { select: { matchType: true } } } });
    if (!saved) throw new NotFoundException('Tournament not found');
    const { capacity, wildcardSlots, ...format } = input;
    const t = { ...saved, capacity: capacity ?? saved.capacity, wildcardSlots: wildcardSlots ?? saved.wildcardSlots };
    const stagesMade = await this.prisma.stage.findMany({ where: { tournamentId }, orderBy: { order: 'asc' }, select: { id: true, status: true, isFinal: true, config: true } });
    const made = stagesMade.length;
    const old = this.config(t);
    const { preset, ...c } = format;
    if (made && t.capacity !== saved.capacity) throw new BadRequestException('Stage 1 already exists, so the number of slots cannot change');
    if (preset) {
      // A preset fills the bracket from the slots and Wild Card places (old site FORMATS).
      if (made) throw new BadRequestException('Stages already exist; remove them before choosing a preset');
      const f = PRESETS[preset];
      checkCapacity(t.game.matchType, t.capacity);
      const b = E.suggestPath(t.capacity, t.wildcardSlots, f.stage1Top, f.laterTop) as { path: number[]; wcStage: number };
      Object.assign(c, { template: null, path: b.path, wcStage: b.wcStage, matches: [...b.path.map(() => f.matches), f.finalMatches], finalMode: f.finalMode });
    }
    if (c.template !== undefined && (c.template ?? null) !== (old.template ?? null) && made)
      throw new BadRequestException('Stages already exist; remove them before changing the template');
    const nextTpl = c.template !== undefined ? c.template : old.template;
    if (nextTpl) return this.setTemplate(p, saved, { ...old, ...c, template: nextTpl }, stagesMade);
    // Stages that already exist keep their team counts.
    if (made && c.path) {
      const oldPath = this.bracket(t).path;
      for (let i = 0; i < made - 1 && i < c.path.length; i++)
        if (Number(c.path[i]) !== Number(oldPath[i])) throw new BadRequestException(`Stage ${i + 2} already exists, so its team count cannot change`);
      const last = stagesMade[made - 1];
      if (last.status === 'DONE' && !last.isFinal && Number(c.path[made - 1]) !== Number(oldPath[made - 1]))
        throw new BadRequestException(`Stage ${made} has finished, so the team count after it cannot change`);
      if (last.isFinal ? c.path.length !== made - 1 : c.path.length < made)
        throw new BadRequestException(`${made} stages already exist, so the number of stages cannot change to ${c.path.length + 1}`);
    }
    const places = t.capacity !== saved.capacity || t.wildcardSlots !== saved.wildcardSlots;
    // New places with the old team counts would not add up, so both are checked together.
    const problems = this.checkFormat(t, places && !c.path && old.path ? { ...old, ...c } : c, made);
    if (problems.length) throw new BadRequestException(problems.join('. '));
    if (c.finalMode === 'rush') {
      const last = (c.path ?? this.bracket(t).path).slice(-1)[0] ?? E.FINAL_TEAMS;
      if (last > E.GROUP_SIZE) throw new BadRequestException('Champion Rush needs a 12-team Grand Final (one room)');
    }
    const next = { ...old, ...c, template: null };
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM arena.tournaments WHERE id = ${tournamentId} FOR UPDATE`;
      await checkPlaces(tx, saved, { capacity, wildcardSlots });
      await tx.tournament.update({ where: { id: tournamentId }, data: { formatConfig: next as object, capacity: t.capacity, wildcardSlots: t.wildcardSlots } });
      await this.syncQualifiers(tx, stagesMade, this.plan({ ...t, formatConfig: next }));
      await this.audit.log(p, { action: 'format.updated', entity: 'tournament', entityId: tournamentId, summary: 'Bracket settings', before: old, after: next }, tx);
    });
    return this.adminView(p, tournamentId);
  }

  /** How many teams go through is kept on each stage, so a new count for the next stage must reach the stage that is running. */
  private async syncQualifiers(tx: Tx, stages: Array<{ id: string; status: string; isFinal: boolean; config: unknown }>, plan: PlanRow[]) {
    for (const [i, s] of stages.entries()) {
      const cfg = cfgOf(s);
      const row = cfg.tpl ? plan.find((r) => r.key === cfg.tpl) : plan[i];
      if (s.status === 'DONE' || s.isFinal || cfg.kind === 'cs' || !row || row.final || row.advancing == null || row.advancing === cfg.toNext) continue;
      await tx.stage.update({ where: { id: s.id }, data: { qualifyTop: row.topN ?? null, config: { ...cfg, toNext: row.advancing, extra: row.extra ?? 0 } as object } });
    }
  }

  /**
   * Template settings: the admin edits only Total and Qualified per stage (old site tplEditor). While no stage exists,
   * the tournament's slots and Wild Card places follow the template (entry stage total, Wild Cards it needs).
   */
  private async setTemplate(p: Principal, t: { id: string; capacity: number; wildcardSlots: number; formatConfig: unknown }, next: FormatConfig, stages: Array<{ id: string; status: string; isFinal: boolean; config: unknown }>) {
    const tpl = (E.TEMPLATES as Record<string, unknown>)[next.template ?? ''];
    if (!tpl) throw new BadRequestException('Unknown template');
    // Only the numbers the template allows: { key: { total, qualified } }.
    const keys = new Set((tpl as { stages: Array<{ key: string }> }).stages.map((d) => d.key));
    const counts: Record<string, { total?: number; qualified?: number | null }> = {};
    for (const [k, v] of Object.entries(next.tplCounts ?? {})) if (keys.has(k)) counts[k] = { total: v.total, qualified: v.qualified };
    next = { ...next, tplCounts: counts };
    const locked = new Set(stages.map((s) => cfgOf(s).tpl).filter((x): x is string => !!x));
    const done = new Set(stages.filter((s) => s.status === 'DONE').map((s) => cfgOf(s).tpl).filter((x): x is string => !!x));
    const problems = E.checkTemplate(tpl, counts, locked, done) as string[];
    if (problems.length) throw new BadRequestException(problems.join('. '));
    const rows = E.tplPlan(tpl, counts) as PlanRow[];
    const slots = rows.find((r) => r.entry === 'slots')?.entering ?? t.capacity;
    const wc = rows.reduce((a, r) => a + (r.entry === 'wc' ? r.entering : r.entry ? 0 : r.wcJoin || 0), 0);
    await this.prisma.$transaction(async (tx) => {
      const data: { formatConfig: object; capacity?: number; wildcardSlots?: number } = { formatConfig: next as object };
      if (!stages.length) {
        const highest = await tx.team.aggregate({ where: { tournamentId: t.id, activeSlotNo: { not: null } }, _max: { activeSlotNo: true } });
        if ((highest._max.activeSlotNo ?? 0) > slots) throw new BadRequestException(`Slot ${highest._max.activeSlotNo} is taken, so the entry stage needs at least that many teams`);
        const wcIn = await tx.team.count({ where: { tournamentId: t.id, entry: 'WILDCARD', status: { in: ['PENDING', 'APPROVED', 'WAITLIST'] } } });
        if (wcIn > wc) throw new BadRequestException(`${wcIn} Wild Card teams are already in, but this template has ${wc} Wild Card places`);
        data.capacity = slots;
        data.wildcardSlots = wc;
      }
      await tx.tournament.update({ where: { id: t.id }, data });
      await this.syncQualifiers(tx, stages, rows);
      await this.audit.log(p, { action: 'format.updated', entity: 'tournament', entityId: t.id, summary: `Template ${next.template}`, before: this.config(t), after: next }, tx);
    });
    return this.adminView(p, t.id);
  }

  // ---------------------------------------------------------------- reads

  private async tournament(id: string) {
    const t = await this.prisma.tournament.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Tournament not found');
    return t;
  }

  private need(p: Principal, perm: string, tournamentId: string) {
    if (!can(p, perm, tournamentId)) throw new ForbiddenException('You do not have permission for this');
  }

  /** Every stage with its groups, teams, matches and standings. staff=true adds room details and check-ins. */
  private async load(tournamentId: string, staff: boolean) {
    const t = await this.tournament(tournamentId);
    const stages = await this.prisma.stage.findMany({
      where: { tournamentId },
      orderBy: { order: 'asc' },
      include: {
        groups: { include: { teams: { orderBy: { seed: 'asc' } } } },
        matches: {
          orderBy: [{ gameNo: 'asc' }],
          include: {
            results: { include: { players: { include: { member: { select: { ign: true, slot: true, gameUid: true } } } } } },
            room: staff,
            checkins: staff,
          },
        },
      },
    });
    stages.forEach((s) => s.groups.sort(byLabel));
    const teamIds = [
      ...new Set([
        ...stages.flatMap((s) => s.groups.flatMap((g) => g.teams.map((x) => x.teamId))),
        ...stages.flatMap((s) => {
          const c = (s.config ?? {}) as { wcTray?: string[]; qualified?: string[] };
          return [...(c.wcTray ?? []), ...(c.qualified ?? [])];
        }),
      ]),
    ];
    const teams = await this.prisma.team.findMany({ where: { id: { in: teamIds } }, select: { id: true, code: true, name: true, logoKey: true, entry: true } });
    const byId = new Map(teams.map((x) => [x.id, x]));
    const shots = new Map<string, string[]>();
    if (staff)
      for (const x of await this.prisma.media.findMany({ where: { tournamentId, matchId: { not: null } }, orderBy: { createdAt: 'asc' }, select: { id: true, matchId: true } }))
        shots.set(x.matchId!, [...(shots.get(x.matchId!) ?? []), x.id]);
    return { t, stages, byId, shots };
  }

  private approvedResults(matches: Array<{ resultStatus: string; results: Array<{ teamId: string; place: number | null; kills: number; noShow: boolean; rounds: number | null; players: unknown[] }> }>): EngineResult[] {
    return matches
      .filter((m) => m.resultStatus === 'APPROVED')
      .map((m) => Object.fromEntries(m.results.map((r) => [r.teamId, { place: r.place ?? 0, kills: r.kills, noShow: r.noShow, rounds: r.rounds ?? undefined, players: r.players }])));
  }

  /** Champion Rush (old site rushState): the first team on match point (>= target) to win a Booyah is champion. */
  private rush(teamIds: string[], matches: Array<{ gameNo: number; resultStatus: string; results: Array<{ teamId: string; place: number | null; kills: number; noShow: boolean }> }>, target: number) {
    const tot: Record<string, number> = Object.fromEntries(teamIds.map((id) => [id, 0]));
    let champion: string | null = null;
    let wonIn: number | null = null;
    for (const m of [...matches].sort((a, b) => a.gameNo - b.gameNo)) {
      if (m.resultStatus !== 'APPROVED') continue;
      if (!champion) {
        const w = m.results.find((r) => r.place === 1 && !r.noShow);
        if (w && (tot[w.teamId] ?? 0) >= target) {
          champion = w.teamId;
          wonIn = m.gameNo;
        }
      }
      for (const r of m.results) if (!r.noShow) tot[r.teamId] = (tot[r.teamId] ?? 0) + (E.matchPoints(r.place, r.kills) as number);
    }
    return { champion, wonIn, target, matchPoint: teamIds.filter((id) => (tot[id] ?? 0) >= target) };
  }

  /**
   * One group of a stage, by kind (old site rowsOf/lobbiesOf): a normal group; a pool of a paired stage (standings from
   * every lobby it plays in, no matches of its own); a lobby (the room two pools share: matches, no standings); or a
   * ClashSquad pair (wins, best-of games). The Grand Final under Champion Rush puts the champion first.
   */
  private unit<
    M extends { groupId: string | null; gameNo: number; resultStatus: string; results: Array<{ teamId: string; place: number | null; kills: number; noShow: boolean; rounds: number | null }> },
    G extends { id: string; label: string; teams: Array<{ teamId: string }> },
  >(s: { isFinal: boolean; config: unknown; groups: G[]; matches: M[] }, g: G, rush: { on: boolean; target: number }) {
    const cfg = cfgOf(s);
    const res = (ms: M[]) => this.approvedResults(ms.map((m) => ({ ...m, results: m.results.map((r) => ({ ...r, players: [] as unknown[] })) })));
    const lobbyPools = cfg.lobbies?.[g.id];
    if (lobbyPools) {
      const ids = s.groups.filter((x) => lobbyPools.includes(x.id)).flatMap((x) => x.teams.map((y) => y.teamId));
      return { kind: 'lobby' as const, ids, rows: [] as Row[], rushInfo: null, matches: s.matches.filter((m) => m.groupId === g.id) };
    }
    const ids = g.teams.map((x) => x.teamId);
    if (cfg.kind === 'paired') return { kind: 'pool' as const, ids, rows: E.standings(ids, res(s.matches)) as Row[], rushInfo: null, matches: [] as M[] };
    const ms = s.matches.filter((m) => m.groupId === g.id);
    if (cfg.kind === 'cs') return { kind: 'pair' as const, ids, rows: E.csRows(ids, res(ms), cfg.bestOf ?? 1) as Row[], rushInfo: null, matches: ms };
    const rows = E.standings(ids, res(ms)) as Row[];
    let rushInfo = null;
    if (s.isFinal && rush.on) {
      rushInfo = this.rush(ids, ms, rush.target);
      const champ = rushInfo.champion;
      if (champ) {
        const i = rows.findIndex((r) => r.teamId === champ);
        if (i > 0) rows.unshift(rows.splice(i, 1)[0]);
        rows.forEach((r, k) => (r.rank = k + 1));
      }
    }
    return { kind: 'group' as const, ids, rows, rushInfo, matches: ms };
  }

  private shape(data: Awaited<ReturnType<CompetitionService['load']>>, staff: boolean) {
    const { t, stages, byId, shots } = data;
    const c = this.config(t);
    const plan = this.plan(t);
    const rr = this.rushRule(t);
    const rushOn = rr.on;
    const target = rr.target;
    const teamOf = (id: string) => {
      const x = byId.get(id);
      return x ? { id: x.id, code: x.code, name: x.name, logoUrl: mediaPath(x.logoKey), wildCard: x.entry === 'WILDCARD' } : { id, code: '', name: 'Unknown team', logoUrl: null, wildCard: false };
    };
    const outStages = stages.map((s) => {
      const scfg = cfgOf(s);
      const groups = s.groups.map((g) => {
        const u = this.unit(s, g, rr);
        const ids = u.ids;
        const ms = u.matches;
        const rows = u.rows.map((r) => ({ ...r, team: teamOf(r.teamId) }));
        return {
          id: g.id,
          label: g.label,
          kind: u.kind,
          name: groupName(g.label, s.name, scfg.kind),
          teams: ids.map(teamOf),
          standings: rows,
          rush: u.rushInfo,
          matches: ms.map((m) => ({
            id: m.id,
            no: m.gameNo,
            map: staff || m.status === 'LIVE' || m.status === 'DONE' || m.resultStatus !== 'NONE' ? m.map : null,
            status: m.status,
            resultStatus: m.resultStatus,
            scheduledAt: m.scheduledAt,
            cancelReason: m.cancelReason,
            ...(staff
              ? {
                  shots: shots.get(m.id) ?? [],
                  room: m.room ? { roomId: m.room.roomId, roomPassword: m.room.roomPassword, releasedAt: m.room.releasedAt } : null,
                  checkins: m.checkins.map((x) => x.teamId),
                }
              : {}),
            results:
              m.resultStatus === 'APPROVED' || staff
                ? m.results
                    .sort((a, b) => (a.noShow ? 99 : a.place ?? 99) - (b.noShow ? 99 : b.place ?? 99))
                    .map((r) => ({
                      teamId: r.teamId,
                      team: teamOf(r.teamId),
                      place: r.place,
                      kills: r.kills,
                      rounds: r.rounds,
                      noShow: r.noShow,
                      points: r.noShow || r.place == null ? 0 : (E.matchPoints(r.place, r.kills) as number),
                      source: r.source,
                      players: r.players.map((x) => ({
                        name: x.member?.ign ?? x.subName ?? '',
                        slot: x.member?.slot ?? null,
                        sub: !x.memberId,
                        kills: x.kills,
                        ...(staff ? { uid: x.member?.gameUid ?? null, ocrText: x.ocrText, ocrConfidence: x.ocrConfidence, verified: x.verified } : {}),
                      })),
                    }))
                : [],
          })),
        };
      });
      const cfg = scfg;
      // Pools and pairs first, then the lobbies they share.
      groups.sort((a, b) => (a.kind === 'lobby' ? 1 : 0) - (b.kind === 'lobby' ? 1 : 0));
      return {
        id: s.id,
        order: s.order,
        name: s.name,
        final: s.isFinal,
        kind: cfg.kind ?? 'br',
        tpl: cfg.tpl ?? null,
        bestOf: cfg.bestOf ?? null,
        unitSize: cfg.unitSize ?? null,
        status: s.status === 'PLANNED' ? 'draft' : s.status === 'LIVE' ? 'published' : 'done',
        matchesPerGroup: s.matchesPerGroup,
        wildCardsJoining: s.wildcardsJoin,
        topN: s.qualifyTop,
        toNext: cfg.toNext ?? null,
        qualified: (cfg.qualified ?? []).map(teamOf),
        wcTray: staff ? (cfg.wcTray ?? []).map(teamOf) : [],
        groups,
      };
    });
    // The plan with the real numbers of stages that exist (old site plan()).
    const planOut = plan.map((ps, i) => {
      const st = outStages[i];
      if (!st) return ps;
      return { ...ps, name: st.name, final: st.final, sizes: st.groups.filter((g) => g.kind !== 'lobby').map((g) => g.teams.length), matches: st.matchesPerGroup };
    });
    return {
      tournament: { id: t.id, slug: t.slug, name: t.name, status: t.status },
      format: { ...c, ...this.bracket(t), finalMode: rushOn ? 'rush' : 'normal', rushTarget: target, template: c.template ?? null, templateLabel: this.template(t)?.label ?? null },
      plan: planOut,
      stages: outStages,
    };
  }

  async adminView(p: Principal, tournamentId: string) {
    if (!can(p, 'match.room.manage', tournamentId) && !can(p, 'tournament.manage', tournamentId) && !can(p, 'result.approve', tournamentId))
      throw new ForbiddenException();
    const v = this.shape(await this.load(tournamentId, true), true);
    const approved = await this.prisma.team.count({ where: { tournamentId, status: 'APPROVED', entry: 'SLOT' } });
    const wcFree = await this.freeWildCards(this.prisma as unknown as Tx, tournamentId);
    return { ...v, approvedSlotTeams: approved, wildCardsWaiting: wcFree.length };
  }

  /** The whole tournament as the public sees it, for the message previews (Admin → WhatsApp). The caller checks permissions. */
  async preview(tournamentId: string) {
    return this.shape(await this.load(tournamentId, false), false);
  }

  async publicView(slug: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!t || t.status === 'DRAFT') throw new NotFoundException('Tournament not found');
    const v = this.shape(await this.load(t.id, false), false);
    // Draft stages are not public yet: show only their plan.
    v.stages = v.stages.filter((s) => s.status !== 'draft');
    return v;
  }

  /** Players leaderboard (old site view=players), from approved results only. */
  async playerBoard(slug: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!t || t.status === 'DRAFT') throw new NotFoundException('Tournament not found');
    const rows = await this.prisma.matchPlayerResult.findMany({
      where: { result: { match: { resultStatus: 'APPROVED', stage: { tournamentId: t.id } } } },
      include: { member: { select: { slot: true, ign: true } }, result: { select: { teamId: true, team: { select: { name: true } } } } },
    });
    const engineRes = rows.map((r) => ({
      [r.result.teamId]: { players: [{ slot: r.member?.slot, name: r.member?.ign ?? r.subName ?? '', kills: r.kills, sub: !r.memberId }] },
    }));
    const names = new Map(rows.map((r) => [r.result.teamId, r.result.team.name]));
    return (E.playerStandings(engineRes) as Array<{ teamId: string; name: string; matches: number; kills: number; best: number; rank: number; sub: boolean }>).map((r) => ({
      rank: r.rank,
      name: r.name,
      team: names.get(r.teamId) ?? '',
      matches: r.matches,
      kills: r.kills,
      best: r.best,
      sub: r.sub,
    }));
  }

  // ---------------------------------------------------------------- stage lifecycle

  private async freeWildCards(tx: Tx, tournamentId: string) {
    const placed = await tx.groupTeam.findMany({ where: { group: { stage: { tournamentId } } }, select: { teamId: true } });
    const stages = await tx.stage.findMany({ where: { tournamentId }, select: { config: true } });
    const inTray = new Set(stages.flatMap((s) => ((s.config ?? {}) as { wcTray?: string[] }).wcTray ?? []));
    const used = new Set([...placed.map((x) => x.teamId), ...inTray]);
    const wc = await tx.team.findMany({ where: { tournamentId, entry: 'WILDCARD', status: 'APPROVED' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    return wc.map((x) => x.id).filter((id) => !used.has(id));
  }

  /**
   * Build the next stage as a draft (old site buildStage): Stage 1 from the approved registered teams by slot,
   * later stages from the previous stage's approved qualifiers. Wild Cards join at the chosen stage and wait in a tray.
   */
  async generateNext(p: Principal, tournamentId: string, mode: Seed) {
    this.need(p, 'tournament.manage', tournamentId);
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM arena.tournaments WHERE id = ${tournamentId} FOR UPDATE`;
        const t = await tx.tournament.findUniqueOrThrow({ where: { id: tournamentId } });
        const stages = await tx.stage.findMany({ where: { tournamentId }, orderBy: { order: 'asc' } });
        const index = stages.length;
        const plan = this.plan(t);
        const ps = plan[index];
        if (!ps) throw new BadRequestException('Every stage of the bracket already exists');
        if (ps.key) return this.generateTpl(tx, p, t, stages, ps, mode);
        let ids: string[];
        if (index === 0) {
          const teams = await tx.team.findMany({ where: { tournamentId, entry: 'SLOT', status: 'APPROVED' }, orderBy: { slotNo: 'asc' }, select: { id: true } });
          ids = teams.map((x) => x.id);
          // Old site stage1Blocked: every slot must hold an approved team.
          const need = ps.entering - ps.wcJoin;
          if (ids.length < need) {
            const down = Math.floor(ids.length / E.GROUP_SIZE) * E.GROUP_SIZE;
            throw new BadRequestException(
              `All ${need} slots must be filled with approved teams first (${ids.length} now, ${need - ids.length} to go).${down >= 24 ? ` Or lower Total slots in Settings to ${down}.` : ''}`,
            );
          }
          ids = ids.slice(0, need);
        } else {
          const prev = stages[index - 1];
          if (prev.status !== 'DONE') throw new BadRequestException(`Finish ${prev.name} first (approve its qualifiers)`);
          ids = ((prev.config ?? {}) as { qualified?: string[] }).qualified ?? [];
        }
        const wcIds = ps.wcJoin ? (await this.freeWildCards(tx, tournamentId)).slice(0, ps.wcJoin) : [];
        if (ps.wcJoin && wcIds.length < ps.wcJoin)
          throw new BadRequestException(`${ps.wcJoin} approved Wild Card teams join here, but only ${wcIds.length} are ready. Add them on the Wild Cards page`);
        const entering = ids.length + wcIds.length;
        const sizes = E.distribute(entering) as number[];
        // Leave room for Wild Cards: spread their places over the groups (largest groups first).
        const cap = sizes.slice();
        let left = wcIds.length;
        let gi = 0;
        while (left > 0) {
          if (cap[gi] > 0) {
            cap[gi]--;
            left--;
          }
          gi = (gi + 1) % cap.length;
        }
        const ordered = mode === 'random' ? (E.shuffle(ids) as string[]) : ids;
        const alloc = (mode === 'seeded' ? E.snakeAllocate(ordered, cap) : E.sequentialAllocate(ordered, cap)) as string[][];
        const final = ps.final;
        const rule = final ? null : (E.qualifyRule(ps.advancing, sizes.length) as { topN: number; extra: number });
        const stage = await tx.stage.create({
          data: {
            tournamentId,
            order: index,
            name: ps.name,
            isFinal: final,
            matchesPerGroup: ps.matches,
            qualifyTop: rule?.topN ?? null,
            wildcardsJoin: wcIds.length,
            config: { toNext: ps.advancing, extra: rule?.extra ?? 0, wcTray: wcIds, mode, kind: 'br', unitSize: E.GROUP_SIZE } as object,
          },
        });
        for (let k = 0; k < alloc.length; k++) {
          const label = final && alloc.length === 1 ? 'Final' : String(k + 1);
          const g = await tx.stageGroup.create({ data: { stageId: stage.id, label } });
          if (alloc[k].length) await tx.groupTeam.createMany({ data: alloc[k].map((teamId, s) => ({ groupId: g.id, stageId: stage.id, teamId, seed: s + 1 })) });
        }
        if (index === 0) await tx.tournament.update({ where: { id: tournamentId }, data: { regOpen: false } });
        await this.audit.log(p, { action: 'stage.generated', entity: 'stage', entityId: stage.id, summary: `${ps.name}: ${alloc.length} groups (${mode})` }, tx);
        return stage.id;
      },
      { timeout: 30_000 },
    ).then(() => this.adminView(p, tournamentId));
  }

  /**
   * A template stage (old site tplBlocked + buildTplStage): stages are made in template order. The entry stage takes the
   * approved registered teams by slot; a Wild Card entry stage takes approved Wild Cards; later stages take the qualifiers
   * of the stages feeding them in turn (1st of each list, then 2nd …), plus the Wild Cards joining there (tray).
   */
  private async generateTpl(tx: Tx, p: Principal, t: { id: string; formatConfig: unknown }, stages: Array<{ id: string; name: string; status: string; config: unknown }>, ps: PlanRow, mode: Seed) {
    const byKey = new Map(stages.map((x) => [cfgOf(x).tpl, x]));
    const tpl = this.template(t)!;
    const c = this.config(t);
    const problems = E.checkTemplate(
      tpl,
      c.tplCounts ?? {},
      new Set(stages.map((x) => cfgOf(x).tpl)),
      new Set(stages.filter((x) => x.status === 'DONE').map((x) => cfgOf(x).tpl)),
    ) as string[];
    if (problems.length) throw new BadRequestException(`The template numbers need fixing in Settings: ${problems[0]}`);
    for (const k of ps.from ?? []) {
      const src = byKey.get(k);
      if (!src || src.status !== 'DONE') throw new BadRequestException(`Finish ${tpl.stages.find((d) => d.key === k)?.name ?? k} first (approve its qualifiers)`);
    }
    const free = await this.freeWildCards(tx, t.id);
    let ids: string[];
    let wcIds: string[] = [];
    if (ps.entry === 'slots') {
      const teams = await tx.team.findMany({ where: { tournamentId: t.id, entry: 'SLOT', status: 'APPROVED' }, orderBy: { slotNo: 'asc' }, select: { id: true } });
      if (teams.length < ps.entering) throw new BadRequestException(`${ps.entering} approved registered teams are needed (${teams.length} now)`);
      ids = teams.slice(0, ps.entering).map((x) => x.id);
    } else if (ps.entry === 'wc') {
      if (free.length < ps.entering) throw new BadRequestException(`${ps.entering} approved Wild Card teams are needed for this stage (${free.length} available). Add them on the Wild Cards page`);
      ids = free.slice(0, ps.entering);
    } else {
      const lists = (ps.from ?? []).map((k) => [...(cfgOf(byKey.get(k)!).qualified ?? [])]);
      ids = [];
      while (lists.some((l) => l.length)) lists.forEach((l) => l.length && ids.push(l.shift()!));
      if (ps.wcJoin && free.length < ps.wcJoin) throw new BadRequestException(`${ps.wcJoin} approved Wild Card teams join here, but only ${free.length} are ready. Add them on the Wild Cards page`);
      wcIds = free.slice(0, ps.wcJoin);
    }
    const n = ps.units ?? 1;
    const size = ps.unitSize ?? E.GROUP_SIZE;
    const cap: number[] = Array(n).fill(size);
    for (let left = wcIds.length, g = 0; left > 0; g = (g + 1) % n) if (cap[g] > 0) (cap[g]--, left--);
    let alloc: string[][] | null = null;
    if (ps.seed === 'pairs' && ps.from?.[0]) {
      const a = E.pairsAllocate(cfgOf(byKey.get(ps.from[0])!).qualifiedBy ?? [], ps.pairs ?? []) as string[][];
      if (a.length === n && a.every((x, i) => x.length <= cap[i]) && a.flat().length === ids.length) alloc = a;
    }
    if (!alloc)
      alloc = (ps.seed === 'tiers'
        ? E.sequentialAllocate(ids, cap)
        : mode === 'random'
          ? E.sequentialAllocate(E.shuffle(ids), cap)
          : mode === 'sequential' || ps.kind === 'cs'
            ? E.sequentialAllocate(ids, cap)
            : E.snakeAllocate(ids, cap)) as string[][];
    const label = (gi: number) =>
      ps.kind === 'cs' ? (ps.final ? 'Final' : `Pair ${gi + 1}`) : ps.labels ? tplLabel(ps.labels, gi)! : n === 1 ? (ps.final ? 'Final' : '1') : String(gi + 1);
    const bestOf = ps.kind === 'cs' ? (ps.bestOf ?? 1) : null;
    const stage = await tx.stage.create({
      data: {
        tournamentId: t.id,
        order: ps.index,
        name: ps.name,
        format: ps.kind === 'cs' ? 'CS_KNOCKOUT' : 'BR_GROUPS',
        isFinal: ps.final,
        matchesPerGroup: bestOf ?? ps.matches,
        bestOf,
        qualifyTop: ps.topN ?? null,
        wildcardsJoin: wcIds.length + (ps.entry === 'wc' ? ids.length : 0),
        config: { toNext: ps.advancing, extra: ps.extra ?? 0, wcTray: wcIds, mode, tpl: ps.key, kind: ps.kind, unitSize: size, bestOf } as object,
      },
    });
    for (let k = 0; k < alloc.length; k++) {
      const g = await tx.stageGroup.create({ data: { stageId: stage.id, label: label(k) } });
      if (alloc[k].length) await tx.groupTeam.createMany({ data: alloc[k].map((teamId, i) => ({ groupId: g.id, stageId: stage.id, teamId, seed: i + 1 })) });
    }
    if (ps.entry === 'slots') await tx.tournament.update({ where: { id: t.id }, data: { regOpen: false } });
    await this.audit.log(p, { action: 'stage.generated', entity: 'stage', entityId: stage.id, summary: `${ps.name}: ${alloc.length} ${ps.kind === 'cs' ? 'pairs' : 'groups'} (${mode})` }, tx);
    return stage.id;
  }

  private async stageFor(p: Principal, stageId: string, perm = 'tournament.manage') {
    const s = await this.prisma.stage.findUnique({ where: { id: stageId } });
    if (!s) throw new NotFoundException('Stage not found');
    this.need(p, perm, s.tournamentId);
    return s;
  }

  /** Delete a draft stage (to generate it again with another seeding). */
  async deleteDraft(p: Principal, stageId: string) {
    const s = await this.stageFor(p, stageId);
    if (s.status !== 'PLANNED') throw new BadRequestException('Only a draft stage can be removed');
    const last = await this.prisma.stage.findFirst({ where: { tournamentId: s.tournamentId }, orderBy: { order: 'desc' } });
    if (last?.id !== s.id) throw new BadRequestException('Only the last stage can be removed');
    await this.prisma.$transaction(async (tx) => {
      await tx.stage.delete({ where: { id: s.id } });
      await this.audit.log(p, { action: 'stage.deleted', entity: 'stage', entityId: s.id, summary: s.name }, tx);
    });
    return this.adminView(p, s.tournamentId);
  }

  /** Move a team between groups of a draft stage, or place a Wild Card from the tray (old site drag in the stage editor). */
  async moveTeam(p: Principal, stageId: string, teamId: string, toGroupId: string | null) {
    const s = await this.stageFor(p, stageId);
    if (s.status !== 'PLANNED') throw new BadRequestException('Teams can be moved only before the stage is published');
    await this.prisma.$transaction(async (tx) => {
      const cfg = { ...((s.config ?? {}) as { wcTray?: string[] }) };
      const tray = cfg.wcTray ?? [];
      const cur = await tx.groupTeam.findUnique({ where: { stageId_teamId: { stageId, teamId } } });
      if (!cur && !tray.includes(teamId)) throw new BadRequestException('That team is not in this stage');
      if (toGroupId) {
        const g = await tx.stageGroup.findFirst({ where: { id: toGroupId, stageId }, include: { _count: { select: { teams: true } } } });
        if (!g) throw new BadRequestException('Unknown group');
        // A group may go over 12 for a moment while swapping; publishing checks every group has exactly 12.
        if (g._count.teams >= (cfgOf(s).unitSize ?? E.GROUP_SIZE) + 1) throw new BadRequestException('That group is full; move a team out of it first');
        if (cur) await tx.groupTeam.delete({ where: { groupId_teamId: { groupId: cur.groupId, teamId } } });
        await tx.groupTeam.create({ data: { groupId: g.id, stageId, teamId, seed: g._count.teams + 1 } });
        cfg.wcTray = tray.filter((x) => x !== teamId);
      } else {
        // Back to the tray (Wild Cards only).
        const team = await tx.team.findUnique({ where: { id: teamId }, select: { entry: true } });
        if (team?.entry !== 'WILDCARD') throw new BadRequestException('Only Wild Card teams go back to the tray');
        if (cur) await tx.groupTeam.delete({ where: { groupId_teamId: { groupId: cur.groupId, teamId } } });
        cfg.wcTray = [...new Set([...tray, teamId])];
      }
      await tx.stage.update({ where: { id: stageId }, data: { config: cfg as object } });
      await this.audit.log(p, { action: 'stage.team_moved', entity: 'stage', entityId: stageId, summary: teamId }, tx);
    });
    return this.adminView(p, s.tournamentId);
  }

  /** Wild Cards in the tray go to the emptiest groups (old site autoPlaceWc). */
  async placeWildCards(p: Principal, stageId: string) {
    const s = await this.stageFor(p, stageId);
    if (s.status !== 'PLANNED') throw new BadRequestException('The stage is already published');
    const tray = ((s.config ?? {}) as { wcTray?: string[] }).wcTray ?? [];
    for (const id of tray) {
      const groups = await this.prisma.stageGroup.findMany({ where: { stageId }, include: { _count: { select: { teams: true } } } });
      const g = groups.reduce((a, b) => (b._count.teams < a._count.teams ? b : a));
      if (g._count.teams >= (cfgOf(s).unitSize ?? E.GROUP_SIZE)) break;
      await this.moveTeam(p, stageId, id, g.id);
      s.config = (await this.prisma.stage.findUniqueOrThrow({ where: { id: stageId } })).config;
    }
    return this.adminView(p, s.tournamentId);
  }

  /**
   * Publish (old site publishStage + makeMatches): every group full (12; a single final may have fewer; template pools and
   * ClashSquad pairs their own size), then the matches from the first match time, 40 minutes apart, 4 groups per day,
   * the final over 2 days. Paired stages get one lobby per pair of pools (A vs B, B vs C, A vs C), each on its own day.
   * ClashSquad pairs play their best-of games 30 minutes apart.
   */
  async publish(p: Principal, stageId: string, startDate?: string) {
    const s = await this.stageFor(p, stageId);
    if (s.status !== 'PLANNED') throw new BadRequestException('The stage is already published');
    const t = await this.tournament(s.tournamentId);
    const c = this.config(t);
    const cfg = cfgOf(s);
    const kind = cfg.kind ?? 'br';
    const groups = (await this.prisma.stageGroup.findMany({ where: { stageId }, include: { teams: { orderBy: { seed: 'asc' } } } })).sort(byLabel);
    const tray = cfg.wcTray ?? [];
    if (tray.length) throw new BadRequestException(`Place the ${tray.length} Wild Card team(s) in groups first`);
    const single = s.isFinal && groups.length === 1 && kind === 'br';
    const size = kind !== 'br' ? (cfg.unitSize ?? E.GROUP_SIZE) : single ? Math.min(E.GROUP_SIZE, groups[0].teams.length) : (cfg.unitSize ?? E.GROUP_SIZE);
    const off = groups.find((g) => g.teams.length !== size && !single);
    if (off) throw new BadRequestException(`Every ${kind === 'cs' ? 'pair' : 'group'} needs exactly ${size} teams: ${groupName(off.label, s.name, kind)} has ${off.teams.length}`);
    if (single && groups[0].teams.length < 2) throw new BadRequestException('The final needs at least 2 teams');
    const day0 = this.startDay(startDate ?? (t.startsAt ? t.startsAt.toISOString() : undefined));
    const maps = c.maps?.length ? c.maps : MAPS;
    const gap = kind === 'cs' ? 30 : c.gapMinutes && c.gapMinutes >= 10 ? c.gapMinutes : 40;
    const [hh, mm] = (c.firstTime ?? '18:00').split(':').map(Number);
    const startMin = (Number.isFinite(hh) ? hh : 18) * 60 + (Number.isFinite(mm) ? mm : 0);
    const n = kind === 'cs' ? (cfg.bestOf ?? s.bestOf ?? 1) : s.matchesPerGroup;
    const half = Math.ceil(n / 2);
    await this.prisma.$transaction(
      async (tx) => {
        // Rooms: the groups themselves, or (paired) one lobby per pair of pools.
        let rooms: Array<{ id: string; teamIds: string[] }> = groups.map((g) => ({ id: g.id, teamIds: g.teams.map((x) => x.teamId) }));
        const nextCfg: StageCfg = { ...cfg };
        if (kind === 'paired') {
          nextCfg.lobbies = {};
          rooms = [];
          for (const [ai, bi] of E.pairLobbies(groups.length) as number[][]) {
            const [ga, gb] = [groups[ai], groups[bi]];
            const lobby = await tx.stageGroup.create({ data: { stageId, label: `${ga.label} vs ${gb.label}`.slice(0, 20) } });
            nextCfg.lobbies[lobby.id] = [ga.id, gb.id];
            rooms.push({ id: lobby.id, teamIds: [...ga.teams, ...gb.teams].map((x) => x.teamId) });
          }
        }
        const firstAt = new Map<string, Date>();
        for (let gi = 0; gi < rooms.length; gi++) {
          for (let i = 0; i < n; i++) {
            const day = kind === 'paired' ? gi : kind === 'cs' ? 0 : s.isFinal ? (i < half ? 0 : 1) : Math.floor(gi / 4);
            const k = kind !== 'cs' && s.isFinal ? i % half : i;
            const when = new Date(day0.getTime() + day * 86_400_000 + (startMin + k * gap) * 60_000);
            if (i === 0) for (const id of rooms[gi].teamIds) if (!firstAt.has(id)) firstAt.set(id, when);
            await tx.match.create({ data: { stageId, groupId: rooms[gi].id, gameNo: i + 1, map: kind === 'cs' ? 'Clash Squad' : maps[i % maps.length], scheduledAt: when } });
          }
        }
        await tx.stage.update({ where: { id: stageId }, data: { status: 'LIVE', config: nextCfg as object } });
        if (t.status !== 'RUNNING') await tx.tournament.update({ where: { id: t.id }, data: { status: 'RUNNING', regOpen: false } });
        // Tell every team its group and first match (old site 'stage_group' WhatsApp/email).
        const teams = await tx.team.findMany({ where: { id: { in: groups.flatMap((g) => g.teams.map((x) => x.teamId)) } }, select: { id: true, name: true, loginEmail: true } });
        const byId = new Map(teams.map((x) => [x.id, x]));
        for (const g of groups) {
          for (const [slot, gt] of g.teams.entries()) {
            const team = byId.get(gt.teamId);
            if (!team) continue;
            await this.outbox.queueEmail(tx, {
              key: `stage-group:${stageId}:${team.id}`,
              to: team.loginEmail,
              template: 'stage-group',
              teamId: team.id,
              payload: { team: team.name, tournament: t.name, stage: s.name, group: groupName(g.label, s.name, kind), slot: slot + 1, firstMatch: (firstAt.get(team.id) ?? day0).toISOString() },
            });
          }
        }
        await this.audit.log(p, { action: 'stage.published', entity: 'stage', entityId: stageId, summary: `${s.name}: ${rooms.length} ${kind === 'cs' ? 'pairs' : 'rooms'}, ${n} matches each` }, tx);
      },
      { timeout: 60_000 },
    );
    return this.adminView(p, s.tournamentId);
  }

  private startDay(iso?: string) {
    // Midnight IST of the start date (or tomorrow).
    const d = iso ? new Date(iso) : new Date(Date.now() + 86_400_000);
    const ist = new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
    return new Date(`${ist}T00:00:00${IST}`);
  }

  /** Qualifiers of a stage (old site qualifiersOf): Top N of each group, then the best next-placed teams. */
  private async computeQualifiers(stageId: string) {
    const s = await this.prisma.stage.findUniqueOrThrow({
      where: { id: stageId },
      include: { groups: { include: { teams: { orderBy: { seed: 'asc' } } } }, matches: { include: { results: true } }, tournament: true },
    });
    s.groups.sort(byLabel);
    const cfg = cfgOf(s);
    const units = s.groups.filter((g) => !cfg.lobbies?.[g.id]);
    const target = cfg.toNext ?? (s.qualifyTop ?? 0) * units.length;
    const rr = this.rushRule(s.tournament);
    const lists = units.map((g) => this.unit(s, g, rr).rows);
    const qualified = s.isFinal ? [] : (E.qualifyFromUnits(lists, target) as string[]);
    // Qualifiers of each group, in group order (a later 'pairs' stage merges them: A+B, C+D).
    const qualifiedBy = units.map((g) => qualified.filter((id) => g.teams.some((x) => x.teamId === id)));
    return { s, qualified, qualifiedBy, units, lists };
  }

  /** Approve the qualifiers or finish the tournament (old site qualifyStage), and tell every team. */
  async qualify(p: Principal, stageId: string) {
    const st = await this.stageFor(p, stageId);
    if (st.status !== 'LIVE') throw new BadRequestException(st.status === 'DONE' ? 'Already done' : 'Publish the stage first');
    const open = await this.prisma.match.count({ where: { stageId, resultStatus: { notIn: ['APPROVED', 'SKIPPED'] } } });
    if (open) throw new BadRequestException(`${open} match(es) still need approved results`);
    const { s, qualified, qualifiedBy, units, lists } = await this.computeQualifiers(stageId);
    const t = s.tournament;
    // Cancelled matches do not block the stage, but a group where nothing was played has no real ranking.
    const empty = units.filter((_, i) => lists[i].length && lists[i].every((r) => !r.played && !r.noShows));
    if (empty.length) throw new BadRequestException(`${empty.map((g) => groupName(g.label, s.name, cfgOf(s).kind)).join(', ')}: no match was played. Give a cancelled match a new time first.`);
    const cs = cfgOf(s).kind === 'cs';
    // The final ranks every finalist together when it has several groups (old site finalRows).
    const finalRows = s.isFinal && lists.length > 1 ? (E.standings(lists.flat().map((r) => r.teamId), this.approvedResults(s.matches.map((m) => ({ ...m, results: m.results.map((r) => ({ ...r, players: [] })) })))) as Row[]) : null;
    await this.prisma.$transaction(
      async (tx) => {
        const cfg = { ...((s.config ?? {}) as object), qualified, qualifiedBy };
        await tx.stage.update({ where: { id: stageId }, data: { status: 'DONE', config: cfg } });
        if (s.isFinal) await tx.tournament.update({ where: { id: t.id }, data: { status: 'FINISHED' } });
        const teams = await tx.team.findMany({ where: { id: { in: lists.flat().map((r) => r.teamId) } }, select: { id: true, name: true, loginEmail: true } });
        const byId = new Map(teams.map((x) => [x.id, x]));
        for (const [gi, rows] of (finalRows ? [finalRows] : lists).entries())
          for (const r of rows) {
            const team = byId.get(r.teamId);
            if (!team) continue;
            const through = qualified.includes(r.teamId);
            await this.outbox.queueEmail(tx, {
              key: `stage-result:${stageId}:${team.id}`,
              to: team.loginEmail,
              template: 'stage-result',
              teamId: team.id,
              payload: { team: team.name, tournament: t.name, stage: s.name, group: s.isFinal ? s.name : groupName(units[gi].label, s.name, cfgOf(s).kind), rank: r.rank, points: r.points, score: cs ? `${r.wins ?? 0} game win(s)` : `${r.points} points`, outcome: s.isFinal ? (r.rank === 1 ? 'Champions' : 'Tournament complete') : through ? 'Qualified for the next stage' : 'Eliminated' },
            });
          }
        await this.audit.log(p, { action: s.isFinal ? 'tournament.finished' : 'stage.qualified', entity: 'stage', entityId: stageId, summary: s.isFinal ? 'Tournament finished' : `${s.name}: ${qualified.length} teams through` }, tx);
      },
      { timeout: 60_000 },
    );
    return this.adminView(p, s.tournamentId);
  }

  // ---------------------------------------------------------------- matches

  private async matchFor(p: Principal, matchId: string, perm: string) {
    const m = await this.prisma.match.findUnique({ where: { id: matchId }, include: { stage: true, group: { include: { teams: true } } } });
    if (!m) throw new NotFoundException('Match not found');
    this.need(p, perm, m.stage.tournamentId);
    return m;
  }

  /** "Stage 1 · Group 3 · Match 2" (a paired stage's room: "Lobby A vs B"). */
  private matchLabel(m: { gameNo: number; groupId: string | null; stage: { name: string; config: unknown }; group: { label: string } | null }) {
    const cfg = cfgOf(m.stage);
    const g = m.group ? (cfg.lobbies?.[m.groupId ?? ''] ? `Lobby ${m.group.label}` : groupName(m.group.label, m.stage.name, cfg.kind)) : '';
    return `${m.stage.name}${g && m.group?.label !== 'Final' ? ` · ${g}` : ''} · ${cfg.kind === 'cs' ? 'Game' : 'Match'} ${m.gameNo}`;
  }

  /** Old site match_result: every team that played gets its result on the WhatsApp queue once the result is approved. */
  private async queueMatchResults(tx: Tx, matchId: string) {
    const m = await tx.match.findUniqueOrThrow({ where: { id: matchId }, include: { stage: true, group: true, results: true } });
    const caps = await this.outbox.captains(tx, m.results.map((r) => r.teamId));
    const match = this.matchLabel(m);
    for (const r of m.results) {
      const cap = caps.get(r.teamId);
      if (r.noShow || !cap) continue;
      const other = m.results.find((x) => x.teamId !== r.teamId);
      await this.outbox.queueWhatsapp(tx, {
        teamId: r.teamId,
        key: `match-result:${matchId}:${r.teamId}`,
        to: cap.mobile,
        template: 'match-result',
        payload: {
          tournamentId: m.stage.tournamentId,
          team: cap.team,
          captain: cap.captain,
          match,
          place: r.place,
          kills: r.kills,
          points: r.place ? (E.matchPoints(r.place, r.kills) as number) : 0,
          rounds: r.rounds,
          opponentRounds: r.rounds != null ? (other?.rounds ?? 0) : null,
          won: r.rounds === 4,
        },
      });
    }
  }

  /** Old site match_reminder button: the next match of every room of a stage, to its teams (WhatsApp queue). */
  async remindStage(p: Principal, stageId: string) {
    const s = await this.stageFor(p, stageId, 'match.room.manage');
    if (s.status !== 'LIVE') throw new BadRequestException('The stage is not running');
    let n = 0;
    await this.prisma.$transaction(
      async (tx) => {
        const ms = await tx.match.findMany({ where: { stageId, resultStatus: { in: ['NONE', 'REJECTED'] }, status: { not: 'SKIPPED' } }, orderBy: [{ scheduledAt: 'asc' }, { gameNo: 'asc' }], include: { stage: true, group: { include: { teams: true } } } });
        const seen = new Set<string>();
        for (const m of ms) {
          if (!m.groupId || seen.has(m.groupId)) continue;
          seen.add(m.groupId);
          const ids = await this.playTeamIds(m, tx);
          const caps = await this.outbox.captains(tx, ids);
          const time = m.scheduledAt ? m.scheduledAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : 'the set time';
          for (const id of ids) {
            const cap = caps.get(id);
            if (!cap) continue;
            await this.outbox.queueWhatsapp(tx, {
              teamId: id,
              key: `match-reminder:${m.id}:${m.scheduledAt?.getTime() ?? 0}:${id}`,
              to: cap.mobile,
              template: 'match-reminder',
              payload: { tournamentId: s.tournamentId, team: cap.team, captain: cap.captain, match: this.matchLabel(m), time, map: cfgOf(m.stage).kind === 'cs' ? null : m.map },
            });
            n++;
          }
        }
        await this.audit.log(p, { action: 'match.reminder', entity: 'stage', entityId: stageId, summary: `${n} reminders queued` }, tx);
      },
      { timeout: 60_000 },
    );
    return { queued: n };
  }

  /** Old site tournament_reminder button: every approved team, by email and on the WhatsApp queue. */
  async remindTournament(p: Principal, tournamentId: string) {
    this.need(p, 'tournament.manage', tournamentId);
    const t = await this.tournament(tournamentId);
    const firstMatch = await this.prisma.match.findFirst({ where: { stage: { tournamentId }, scheduledAt: { not: null } }, orderBy: { scheduledAt: 'asc' }, select: { scheduledAt: true } });
    const at = firstMatch?.scheduledAt ?? t.startsAt;
    if (!at) throw new BadRequestException('Set the tournament start date in Settings first');
    const whenText = at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ' IST';
    let n = 0;
    await this.prisma.$transaction(
      async (tx) => {
        const teams = await tx.team.findMany({ where: { tournamentId, status: 'APPROVED' }, select: { id: true, name: true, loginEmail: true } });
        for (const team of teams) {
          await this.outbox.queueEmail(tx, { key: `tournament-reminder:${tournamentId}:${team.id}`, to: team.loginEmail, template: 'tournament-reminder', teamId: team.id, payload: { tournament: t.name, team: team.name, when: whenText, at: at.toISOString() } });
          n++;
        }
        await this.audit.log(p, { action: 'tournament.reminder', entity: 'tournament', entityId: tournamentId, summary: `${n} reminders queued` }, tx);
      },
      { timeout: 60_000 },
    );
    return { queued: n };
  }

  /** Teams that play in a match's room: its group, or (paired lobby) both pools. */
  async playTeamIds(m: { groupId: string | null; stage: { config: unknown }; group: { teams: Array<{ teamId: string }> } | null }, tx: Tx | PrismaService = this.prisma) {
    const pools = cfgOf(m.stage).lobbies?.[m.groupId ?? ''];
    if (pools) return (await tx.groupTeam.findMany({ where: { groupId: { in: pools } }, orderBy: { seed: 'asc' }, select: { teamId: true } })).map((x) => x.teamId);
    return m.group?.teams.map((x) => x.teamId) ?? [];
  }

  /**
   * ClashSquad (old site csSettle): once a pair is decided, its remaining games are skipped. A corrected game can change
   * who leads, so skipped games come back first and are skipped again only if still not needed.
   */
  private async csSettle(tx: Tx, stage: { config: unknown }, groupId: string | null) {
    const cfg = cfgOf(stage);
    if (cfg.kind !== 'cs' || !groupId) return;
    await tx.match.updateMany({ where: { groupId, resultStatus: 'SKIPPED' }, data: { status: 'SCHEDULED', resultStatus: 'NONE' } });
    const g = await tx.stageGroup.findUniqueOrThrow({ where: { id: groupId }, include: { teams: { orderBy: { seed: 'asc' } }, matches: { include: { results: true } } } });
    const ids = g.teams.map((x) => x.teamId);
    const tie = E.csTie(ids, this.approvedResults(g.matches.map((m) => ({ ...m, results: m.results.map((r) => ({ ...r, players: [] })) }))), cfg.bestOf ?? 1) as { decided: boolean };
    if (tie.decided) await tx.match.updateMany({ where: { groupId, resultStatus: { in: ['NONE', 'REJECTED'] } }, data: { status: 'SKIPPED', resultStatus: 'SKIPPED' } });
  }

  async updateMatch(p: Principal, matchId: string, patch: { status?: 'SCHEDULED' | 'CHECKIN' | 'LIVE' | 'DONE'; scheduledAt?: Date; map?: string }) {
    const m = await this.matchFor(p, matchId, 'match.room.manage');
    if (m.resultStatus === 'APPROVED' && patch.status) throw new BadRequestException('This match already has approved results');
    if (m.status === 'SKIPPED') throw new BadRequestException(m.cancelReason ? 'This match is cancelled. Give it a new time first.' : 'This game is not needed');
    if (patch.status === 'DONE' && m.status !== 'LIVE') throw new BadRequestException('Mark the match LIVE first');
    await this.prisma.$transaction(async (tx) => {
      await tx.match.update({ where: { id: matchId }, data: patch });
      await this.audit.log(p, { action: 'match.updated', entity: 'match', entityId: matchId, summary: `${m.stage.name} · ${m.group?.label ?? ''} · Match ${m.gameNo}`, after: patch }, tx);
    });
    return this.adminView(p, m.stage.tournamentId);
  }

  /** Checks shared by "Move match" and "Cancel match": the stage is running and no result was entered yet. */
  private async unplayed(p: Principal, matchId: string, perm: string) {
    const m = await this.matchFor(p, matchId, perm);
    if (m.stage.status !== 'LIVE') throw new BadRequestException('The stage is not running');
    if (m.resultStatus !== 'NONE' && !m.cancelReason) throw new BadRequestException(m.resultStatus === 'SKIPPED' ? 'This game is not needed' : 'This match already has results');
    return m;
  }

  /** Tells every team of the match (email and WhatsApp), and drops older unsent messages about it. */
  private async tellMatch(tx: Tx, m: Awaited<ReturnType<CompetitionService['matchFor']>>, template: 'match-moved' | 'match-cancelled', stamp: number, extra: Record<string, unknown>) {
    await this.outbox.dropMatchMessages(tx, m.id);
    const ids = await this.playTeamIds(m, tx);
    const caps = await this.outbox.captains(tx, ids);
    const t = await tx.tournament.findUniqueOrThrow({ where: { id: m.stage.tournamentId }, select: { name: true } });
    for (const id of ids) {
      const cap = caps.get(id);
      if (!cap) continue;
      await this.outbox.queueEmail(tx, { key: `${template}:${m.id}:${stamp}:${id}`, to: cap.email, template, teamId: id, payload: { tournament: t.name, team: cap.team, match: this.matchLabel(m), ...extra } });
    }
    return ids.length;
  }

  /** A new time for a match that has not been played (also brings a cancelled match back). Check-in and room start again. */
  async moveMatch(p: Principal, matchId: string, at: Date, reason: string) {
    const m = await this.unplayed(p, matchId, 'match.room.manage');
    if (at.getTime() <= Date.now()) throw new BadRequestException('Choose a time in the future');
    if (!m.cancelReason && m.scheduledAt?.getTime() === at.getTime()) throw new BadRequestException('The match already has that time');
    await this.prisma.$transaction(
      async (tx) => {
        await tx.match.update({ where: { id: matchId }, data: { scheduledAt: at, status: 'SCHEDULED', resultStatus: 'NONE', cancelReason: null } });
        await tx.matchCheckin.deleteMany({ where: { matchId } });
        await tx.matchRoom.deleteMany({ where: { matchId } });
        const n = await this.tellMatch(tx, m, 'match-moved', Date.now(), { at: at.toISOString(), reason });
        await this.audit.log(p, { action: 'match.moved', entity: 'match', entityId: matchId, summary: `${this.matchLabel(m)}: ${reason} (${n} teams told)`, before: { at: m.scheduledAt }, after: { at } }, tx);
      },
      { timeout: 30_000 },
    );
    return this.adminView(p, m.stage.tournamentId);
  }

  /** Cancelled matches do not count and do not block the stage. "Move match" gives them a new time. */
  async cancelMatch(p: Principal, matchId: string, reason: string) {
    const m = await this.unplayed(p, matchId, 'result.approve');
    if (m.cancelReason) throw new BadRequestException('This match is already cancelled');
    if (cfgOf(m.stage).kind === 'cs') throw new BadRequestException('A ClashSquad game decides who goes through, so it can be moved but not cancelled');
    await this.prisma.$transaction(
      async (tx) => {
        await tx.match.update({ where: { id: matchId }, data: { status: 'SKIPPED', resultStatus: 'SKIPPED', cancelReason: reason } });
        await tx.matchCheckin.deleteMany({ where: { matchId } });
        await tx.matchRoom.deleteMany({ where: { matchId } });
        const n = await this.tellMatch(tx, m, 'match-cancelled', Date.now(), { reason });
        await this.audit.log(p, { action: 'match.cancelled', entity: 'match', entityId: matchId, summary: `${this.matchLabel(m)}: ${reason} (${n} teams told)` }, tx);
      },
      { timeout: 30_000 },
    );
    return this.adminView(p, m.stage.tournamentId);
  }

  /** Room ID and password (old site room panel). Teams see them on My Team from 15 minutes before the start, or once released. */
  async setRoom(p: Principal, matchId: string, roomId: string, roomPassword: string, release: boolean) {
    const m = await this.matchFor(p, matchId, 'match.room.manage');
    if (m.status === 'SKIPPED') throw new BadRequestException(m.cancelReason ? 'This match is cancelled. Give it a new time first.' : 'This game is not needed');
    await this.prisma.$transaction(async (tx) => {
      await tx.matchRoom.upsert({
        where: { matchId },
        create: { matchId, roomId, roomPassword, releasedAt: release ? new Date() : null },
        update: { roomId, roomPassword, releasedAt: release ? new Date() : null },
      });
      if (m.status === 'SCHEDULED') await tx.match.update({ where: { id: matchId }, data: { status: 'CHECKIN' } });
      if (release) {
        // Old site match_room: checked-in teams (all teams of the room if nobody checked in yet).
        const ids = await this.playTeamIds(m, tx);
        const inIds = (await tx.matchCheckin.findMany({ where: { matchId }, select: { teamId: true } })).map((x) => x.teamId);
        const to = inIds.length ? ids.filter((id) => inIds.includes(id)) : ids;
        const caps = await this.outbox.captains(tx, to);
        for (const id of to) {
          const cap = caps.get(id);
          if (!cap) continue;
          await this.outbox.queueWhatsapp(tx, {
            teamId: id,
            key: `match-room:${matchId}:${id}:${roomId}`,
            to: cap.mobile,
            template: 'match-room',
            payload: { tournamentId: m.stage.tournamentId, team: cap.team, captain: cap.captain, match: this.matchLabel(m), roomId, roomPassword, slot: ids.indexOf(id) + 1 },
          });
        }
      }
      await this.audit.log(p, { action: 'match.room_set', entity: 'match', entityId: matchId, summary: `${m.stage.name} · Group ${m.group?.label ?? ''} · Match ${m.gameNo}${release ? ' (released)' : ''}` }, tx);
    });
    return this.adminView(p, m.stage.tournamentId);
  }

  /**
   * Save results (manual entry or OCR publish). Battle royale: places 1..n unique, kills >= 0, every group team once
   * (missing teams become no-shows). approve=true makes them count in the standings at once (needs result.approve).
   */
  async saveResults(p: Principal, matchId: string, rows: ResultRow[], approve: boolean, source: 'manual' | 'ocr', noShots = false) {
    const m = await this.matchFor(p, matchId, 'result.submit');
    if (approve) this.need(p, 'result.approve', m.stage.tournamentId);
    if (m.stage.status !== 'LIVE') throw new BadRequestException('The stage is not running');
    if (m.cancelReason) throw new BadRequestException('This match is cancelled. Give it a new time first.');
    if (m.resultStatus === 'SKIPPED') throw new BadRequestException('This game is not needed: the pair is already decided');
    // Hand-typed results need proof (demo rule). Only someone who may approve results can say there is none.
    if (source === 'manual' && m.resultStatus !== 'APPROVED' && !(await this.prisma.media.count({ where: { matchId } }))) {
      if (!noShots) throw new BadRequestException('Upload at least one screenshot of the result.');
      this.need(p, 'result.approve', m.stage.tournamentId);
      await this.audit.log(p, { action: 'result.no_screenshot', entity: 'match', entityId: matchId, summary: `${this.matchLabel(m)}: results entered without a screenshot` });
    }
    const groupIds = new Set(await this.playTeamIds(m));
    if (cfgOf(m.stage).kind === 'cs') return this.saveCsResult(p, m, [...groupIds], rows, approve);
    const errors: string[] = [];
    const seenTeam = new Set<string>();
    const places = new Set<number>();
    for (const r of rows) {
      if (!groupIds.has(r.teamId)) errors.push(`Team ${r.teamId} is not in this group`);
      if (seenTeam.has(r.teamId)) errors.push('A team is listed twice');
      seenTeam.add(r.teamId);
      if (r.noShow) continue;
      const pl = Number(r.place);
      if (!Number.isInteger(pl) || pl < 1 || pl > groupIds.size) errors.push(`Places must be 1 to ${groupIds.size}`);
      else if (places.has(pl)) errors.push(`Place ${pl} is used twice`);
      places.add(pl);
      if (!Number.isInteger(r.kills ?? 0) || (r.kills ?? 0) < 0) errors.push('Kills must be whole numbers, 0 or more');
      if ((r.players?.length ?? 0) > 4 + E.MAX_SUBS) errors.push('Too many players for one team');
    }
    const played = rows.filter((r) => !r.noShow).length;
    if (!played) errors.push('Enter at least one team');
    if (errors.length) throw new BadRequestException([...new Set(errors)].join('. '));
    // A registered slot number becomes that team's member id.
    const slotTeams = rows.filter((r) => r.players?.some((x) => x.slot && !x.memberId)).map((r) => r.teamId);
    if (slotTeams.length) {
      const ms = await this.prisma.teamMember.findMany({ where: { teamId: { in: slotTeams } }, select: { id: true, teamId: true, slot: true } });
      for (const r of rows)
        for (const x of r.players ?? [])
          if (x.slot && !x.memberId) {
            const hit = ms.find((mm) => mm.teamId === r.teamId && mm.slot === x.slot);
            if (!hit) throw new BadRequestException(`Player slot ${x.slot} is not registered for that team`);
            x.memberId = hit.id;
          }
    }
    // Players must belong to that team.
    const memberIds = rows.flatMap((r) => (r.players ?? []).map((x) => x.memberId).filter((x): x is string => !!x));
    if (memberIds.length) {
      const members = await this.prisma.teamMember.findMany({ where: { id: { in: memberIds } }, select: { id: true, teamId: true } });
      const own = new Map(members.map((x) => [x.id, x.teamId]));
      for (const r of rows) for (const x of r.players ?? []) if (x.memberId && own.get(x.memberId) !== r.teamId) throw new BadRequestException('A player is linked to the wrong team');
    }
    const all = [...groupIds].map((id) => rows.find((r) => r.teamId === id) ?? { teamId: id, noShow: true });
    await this.prisma.$transaction(
      async (tx) => {
        const before = await tx.matchResult.findMany({ where: { matchId }, select: { teamId: true, place: true, kills: true, noShow: true } });
        await tx.matchResult.deleteMany({ where: { matchId } });
        for (const r of all) {
          const kills = r.noShow ? 0 : (r.players?.length ? r.players.reduce((a, x) => a + (x.kills | 0), 0) : (r.kills ?? 0));
          await tx.matchResult.create({
            data: {
              matchId,
              teamId: r.teamId,
              place: r.noShow ? null : Number(r.place),
              kills,
              noShow: !!r.noShow,
              source,
              players: r.players?.length
                ? { create: r.players.map((x) => ({ memberId: x.memberId ?? null, subName: x.memberId ? null : (x.subName ?? '').slice(0, 40), kills: x.kills | 0, ocrText: x.ocrText?.slice(0, 80) ?? null, ocrConfidence: x.ocrConfidence ?? null, verified: !!x.verified })) }
                : undefined,
            },
          });
        }
        await tx.match.update({
          where: { id: matchId },
          data: approve
            ? { status: 'DONE', resultStatus: 'APPROVED', approvedAt: new Date(), approvedById: p.id }
            : { status: 'DONE', resultStatus: 'SUBMITTED' },
        });
        if (approve) await this.queueMatchResults(tx, matchId);
        await this.audit.log(
          p,
          { action: approve ? 'result.approved' : 'result.submitted', entity: 'match', entityId: matchId, summary: `${m.stage.name} · Group ${m.group?.label ?? ''} · Match ${m.gameNo} (${source})`, before, after: all.map((r) => ({ teamId: r.teamId, place: r.place, kills: r.kills, noShow: r.noShow })) },
          tx,
        );
      },
      { timeout: 30_000 },
    );
    return this.adminView(p, m.stage.tournamentId);
  }

  /** One ClashSquad game: both teams' rounds (the winner reaches 4) and kills. */
  private async saveCsResult(p: Principal, m: { id: string; groupId: string | null; gameNo: number; stage: { name: string; config: unknown; tournamentId: string }; group: { label: string } | null }, ids: string[], rows: ResultRow[], approve: boolean) {
    if (rows.length !== 2 || !ids.every((id) => rows.some((r) => r.teamId === id))) throw new BadRequestException('Enter both teams of the pair');
    const res = Object.fromEntries(rows.map((r) => [r.teamId, { rounds: r.rounds, kills: r.kills ?? 0 }]));
    const g = E.csGame(res, ids) as { errors: string[] };
    if (rows.some((r) => !Number.isInteger(r.kills ?? 0) || (r.kills ?? 0) < 0)) g.errors.push('Kills must be whole numbers, 0 or more');
    if (g.errors.length) throw new BadRequestException(g.errors.join('. '));
    await this.prisma.$transaction(async (tx) => {
      await tx.matchResult.deleteMany({ where: { matchId: m.id } });
      for (const r of rows) await tx.matchResult.create({ data: { matchId: m.id, teamId: r.teamId, place: null, rounds: r.rounds ?? 0, kills: r.kills ?? 0, source: 'manual' } });
      await tx.match.update({
        where: { id: m.id },
        data: approve ? { status: 'DONE', resultStatus: 'APPROVED', approvedAt: new Date(), approvedById: p.id } : { status: 'DONE', resultStatus: 'SUBMITTED' },
      });
      if (approve) await this.csSettle(tx, m.stage, m.groupId);
      if (approve) await this.queueMatchResults(tx, m.id);
      await this.audit.log(p, { action: approve ? 'result.approved' : 'result.submitted', entity: 'match', entityId: m.id, summary: `${m.stage.name} · ${m.group?.label ?? ''} · Game ${m.gameNo}`, after: res }, tx);
    });
    return this.adminView(p, m.stage.tournamentId);
  }

  async decideResult(p: Principal, matchId: string, decision: 'APPROVE' | 'REJECT') {
    const m = await this.matchFor(p, matchId, 'result.approve');
    if (m.resultStatus !== 'SUBMITTED' && !(decision === 'REJECT' && m.resultStatus === 'APPROVED'))
      throw new BadRequestException(decision === 'APPROVE' ? 'There are no submitted results to approve' : 'Nothing to reject');
    const st = await this.prisma.stage.findUnique({ where: { id: m.stageId } });
    if (st?.status === 'DONE') throw new ConflictException('This stage is finished; its results are locked');
    await this.prisma.$transaction(async (tx) => {
      await tx.match.update({
        where: { id: matchId },
        data: decision === 'APPROVE' ? { resultStatus: 'APPROVED', approvedAt: new Date(), approvedById: p.id } : { resultStatus: 'REJECTED', approvedAt: null, approvedById: null },
      });
      await this.csSettle(tx, m.stage, m.groupId);
      if (decision === 'APPROVE') await this.queueMatchResults(tx, matchId);
      await this.audit.log(p, { action: decision === 'APPROVE' ? 'result.approved' : 'result.rejected', entity: 'match', entityId: matchId, summary: `${m.stage.name} · Group ${m.group?.label ?? ''} · Match ${m.gameNo}` }, tx);
    });
    return this.adminView(p, m.stage.tournamentId);
  }

  // ---------------------------------------------------------------- team side

  /** My Team: my group, upcoming matches, room details from 15 minutes before (or once released), check-in state. */
  async teamMatches(p: Principal) {
    if (p.type !== 'team') throw new ForbiddenException();
    const entries = await this.prisma.groupTeam.findMany({ where: { teamId: p.id }, include: { group: { include: { stage: true } } } });
    const now = Date.now();
    const live = entries.filter((e) => e.group.stage.status !== 'PLANNED').sort((a, b) => b.group.stage.order - a.group.stage.order);
    // A pool of a paired stage plays in the lobbies it shares with the other pools.
    const roomsOf = (e: (typeof live)[number]) => {
      const lobbies = Object.entries(cfgOf(e.group.stage).lobbies ?? {}).filter(([, pools]) => pools.includes(e.groupId)).map(([id]) => id);
      return lobbies.length ? lobbies : [e.groupId];
    };
    const matches = await this.prisma.match.findMany({
      where: { groupId: { in: live.flatMap(roomsOf) } },
      orderBy: [{ scheduledAt: 'asc' }, { gameNo: 'asc' }],
      include: { group: { select: { label: true } }, room: true, checkins: { where: { teamId: p.id } }, results: { where: { teamId: p.id } } },
    });
    return live.map((e) => {
        const kind = cfgOf(e.group.stage).kind ?? 'br';
        const rooms = roomsOf(e);
        return {
        stage: e.group.stage.name,
        stageStatus: e.group.stage.status,
        kind,
        group: groupName(e.group.label, e.group.stage.name, kind),
        slot: e.seed,
        matches: matches.filter((m) => m.groupId && rooms.includes(m.groupId)).map((m) => {
          const soon = m.scheduledAt ? m.scheduledAt.getTime() - now <= 15 * 60_000 : false;
          const show = !!m.room && (soon || !!m.room.releasedAt) && m.status !== 'DONE' && m.status !== 'SKIPPED';
          const r = m.results[0];
          return {
            id: m.id,
            no: m.gameNo,
            lobby: rooms.length > 1 ? m.group?.label ?? null : null,
            map: m.status === 'LIVE' || m.status === 'DONE' || show ? m.map : null,
            status: m.status,
            cancelReason: m.cancelReason,
            scheduledAt: m.scheduledAt,
            checkedIn: m.checkins.length > 0,
            canCheckIn: m.status !== 'DONE' && m.status !== 'SKIPPED' && m.status !== 'LIVE' && !!m.scheduledAt && m.scheduledAt.getTime() - now <= 60 * 60_000,
            room: show ? { roomId: m.room!.roomId, roomPassword: m.room!.roomPassword } : null,
            result: m.resultStatus === 'APPROVED' && r ? { place: r.place, kills: r.kills, rounds: r.rounds, noShow: r.noShow, points: r.noShow || r.place == null ? 0 : E.matchPoints(r.place, r.kills) } : null,
          };
        }),
      };
    });
  }

  async checkIn(p: Principal, matchId: string) {
    if (p.type !== 'team') throw new ForbiddenException();
    const m = await this.prisma.match.findUnique({ where: { id: matchId }, include: { stage: true, group: { include: { teams: true } } } });
    if (!m || !(await this.playTeamIds(m)).includes(p.id)) throw new NotFoundException('Match not found');
    if (m.status === 'DONE' || m.status === 'SKIPPED' || m.status === 'LIVE') throw new BadRequestException('Check-in is closed for this match');
    if (!m.scheduledAt || m.scheduledAt.getTime() - Date.now() > 60 * 60_000) throw new BadRequestException('Check-in opens 1 hour before the match');
    await this.prisma.matchCheckin.upsert({ where: { matchId_teamId: { matchId, teamId: p.id } }, create: { matchId, teamId: p.id }, update: {} });
    await this.audit.log(p, { action: 'match.checkin', entity: 'match', entityId: matchId });
    return { ok: true };
  }

  /** Admin: check in every team of the match at once (demo checkinAll), e.g. when teams confirmed on a call. */
  async checkInAll(p: Principal, matchId: string) {
    const m = await this.matchFor(p, matchId, 'match.room.manage');
    if (m.status === 'DONE' || m.status === 'SKIPPED') throw new BadRequestException('This match is already finished');
    const ids = await this.playTeamIds(m);
    await this.prisma.$transaction(async (tx) => {
      for (const teamId of ids) await tx.matchCheckin.upsert({ where: { matchId_teamId: { matchId, teamId } }, create: { matchId, teamId }, update: {} });
      await this.audit.log(p, { action: 'match.checkin_all', entity: 'match', entityId: matchId, summary: `${m.stage.name} · ${m.group?.label ?? ''} · Match ${m.gameNo}: ${ids.length} teams` }, tx);
    });
    return this.adminView(p, m.stage.tournamentId);
  }
}
