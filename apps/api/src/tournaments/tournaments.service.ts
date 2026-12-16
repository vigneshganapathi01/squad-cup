import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as E from '@justice/engine';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { can, Principal } from '../auth/principal';
import { mediaPath } from '../site/site.service';

export interface TournamentInput {
  gameId: string;
  slug: string;
  name: string;
  organiser?: string;
  capacity: number;
  wildcardSlots?: number;
  codePrefix?: string;
  prizePool?: string;
}

export interface TournamentPatch {
  name?: string;
  organiser?: string | null;
  status?: 'DRAFT' | 'REGISTRATION' | 'RUNNING' | 'FINISHED' | 'ARCHIVED';
  capacity?: number;
  wildcardSlots?: number;
  regOpen?: boolean;
  regOpensAt?: Date | null;
  regClosesAt?: Date | null;
  startsAt?: Date | null;
  prizePool?: string | null;
  rules?: string | null;
  /** One rule per line; null = the standard rules. */
  rulesMatch?: string | null;
  rulesFair?: string | null;
  notifyPaused?: boolean;
}

const ACTIVE = { notIn: ['REJECTED', 'WITHDRAWN'] as ('REJECTED' | 'WITHDRAWN')[] };

const lines = (s: string | null) =>
  (s ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

/** Battle royale groups are always 12 teams, so slots must be a multiple of 12 (at least 24). */
export function checkCapacity(matchType: string, capacity: number) {
  if (matchType === 'BATTLE_ROYALE' && !E.slotsOk(capacity)) throw new BadRequestException('Slots must be a multiple of 12, at least 24');
  if (capacity < 2 || capacity > 5000) throw new BadRequestException('Slots must be between 2 and 5000');
}

/** New slot and Wild Card numbers must still hold the teams that are already in. */
export async function checkPlaces(
  tx: Tx,
  t: { id: string; capacity: number; game: { matchType: string } },
  next: { capacity?: number; wildcardSlots?: number },
) {
  if (next.capacity !== undefined && next.capacity !== t.capacity) {
    checkCapacity(t.game.matchType, next.capacity);
    const highest = await tx.team.aggregate({ where: { tournamentId: t.id, activeSlotNo: { not: null } }, _max: { activeSlotNo: true } });
    if ((highest._max.activeSlotNo ?? 0) > next.capacity)
      throw new BadRequestException(`Slot ${highest._max.activeSlotNo} is taken, so slots cannot go below that`);
  }
  if (next.wildcardSlots !== undefined) {
    const wc = await tx.team.count({ where: { tournamentId: t.id, entry: 'WILDCARD', status: ACTIVE } });
    if (next.wildcardSlots < wc) throw new BadRequestException(`${wc} Wild Card teams are already in, so places cannot go below that`);
  }
}

@Injectable()
export class TournamentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Public tournament page data, with live slot counts. */
  async publicInfo(slug: string) {
    const t = await this.prisma.tournament.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        organiser: true,
        status: true,
        capacity: true,
        wildcardSlots: true,
        regOpen: true,
        regOpensAt: true,
        regClosesAt: true,
        startsAt: true,
        prizePool: true,
        rules: true,
        rulesMatch: true,
        rulesFair: true,
        logoId: true,
        sponsors: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, name: true, logoId: true, linkUrl: true },
        },
        game: { select: { id: true, name: true, teamSize: true, maxSubs: true, uidLabel: true } },
      },
    });
    if (!t || t.status === 'DRAFT') throw new NotFoundException('Tournament not found');
    const [filled, waitlist, running] = await Promise.all([
      this.prisma.team.count({ where: { tournamentId: t.id, activeSlotNo: { not: null } } }),
      this.prisma.team.count({ where: { tournamentId: t.id, status: 'WAITLIST' } }),
      this.prisma.stage.count({ where: { tournamentId: t.id, status: { in: ['LIVE', 'DONE'] } } }),
    ]);
    const { logoId, rulesMatch, rulesFair, sponsors, ...rest } = t;
    return {
      ...rest,
      logoUrl: mediaPath(logoId),
      rulesMatch: lines(rulesMatch),
      rulesFair: lines(rulesFair),
      sponsors: sponsors.map((s) => ({ id: s.id, name: s.name, logoUrl: mediaPath(s.logoId), linkUrl: s.linkUrl })),
      slotsFilled: filled,
      waitlist,
      /** At least one stage is published. */
      started: running > 0,
    };
  }

  /** A logo is public only once the admin has approved the team. Public team list: slot teams only (Wild Card teams stay hidden until the admin publishes them – later phase). */
  async publicTeams(slug: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!t || t.status === 'DRAFT') throw new NotFoundException('Tournament not found');
    const rows = await this.prisma.team.findMany({
      where: { tournamentId: t.id, entry: 'SLOT', status: { in: ['PENDING', 'APPROVED'] } },
      orderBy: { slotNo: 'asc' },
      select: { code: true, name: true, slotNo: true, status: true, logoKey: true },
    });
    return rows.map(({ logoKey, ...x }) => ({ ...x, logoUrl: x.status === 'APPROVED' ? mediaPath(logoKey) : null }));
  }

  async listForStaff(p: Principal) {
    if (p.type !== 'staff') throw new ForbiddenException();
    const all = await this.prisma.tournament.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, slug: true, name: true, status: true, capacity: true, wildcardSlots: true, regOpen: true, gameId: true,
        organiser: true, prizePool: true, regOpensAt: true, regClosesAt: true, startsAt: true, rules: true,
        rulesMatch: true, rulesFair: true, notifyPaused: true, logoId: true, bannerId: true,
      },
    });
    const me = await this.prisma.user.findUnique({ where: { id: p.id }, select: { bannerId: true } });
    // Show only tournaments this staff member has any role in.
    return all
      .filter((t) => [...p.grants.values()].some((scopes) => scopes.has('*') || scopes.has(t.id)))
      // The dashboard banner: this person's own, else the one for everyone.
      .map(({ logoId, bannerId, ...t }) => ({ ...t, logoUrl: mediaPath(logoId), bannerUrl: mediaPath(me?.bannerId ?? bannerId) }));
  }

  async create(p: Principal, input: TournamentInput) {
    if (!can(p, 'tournament.manage')) throw new ForbiddenException('Only admins with access to every tournament can create one');
    const game = await this.prisma.game.findUnique({ where: { id: input.gameId } });
    if (!game) throw new BadRequestException('Unknown game');
    checkCapacity(game.matchType, input.capacity);
    if ((input.wildcardSlots ?? 0) < 0) throw new BadRequestException('Wild Card places cannot be negative');
    const exists = await this.prisma.tournament.findUnique({ where: { slug: input.slug } });
    if (exists) throw new ConflictException('That web address (slug) is already used');
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.tournament.create({
        data: {
          id: input.slug,
          gameId: input.gameId,
          slug: input.slug,
          name: input.name,
          organiser: input.organiser,
          capacity: input.capacity,
          wildcardSlots: input.wildcardSlots ?? 0,
          codePrefix: input.codePrefix ?? 'FF',
          prizePool: input.prizePool,
        },
      });
      await this.audit.log(p, { action: 'tournament.created', entity: 'tournament', entityId: t.id, summary: t.name, after: input }, tx);
      return t;
    });
  }

  async update(p: Principal, id: string, patch: TournamentPatch) {
    if (!can(p, 'tournament.manage', id)) throw new ForbiddenException('You do not have permission for this tournament');
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM arena.tournaments WHERE id = ${id} FOR UPDATE`;
        const t = await tx.tournament.findUnique({ where: { id }, include: { game: true } });
        if (!t) throw new NotFoundException('Tournament not found');
        await checkPlaces(tx, t, patch);
        const before = { name: t.name, status: t.status, capacity: t.capacity, wildcardSlots: t.wildcardSlots, regOpen: t.regOpen, regClosesAt: t.regClosesAt };
        const updated = await tx.tournament.update({ where: { id }, data: patch });
        await this.audit.log(p, { action: 'tournament.updated', entity: 'tournament', entityId: id, summary: updated.name, before, after: patch }, tx);
        return updated;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
