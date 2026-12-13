import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { can, Principal } from '../auth/principal';
import { randomToken, sha256 } from '../common/crypto';
import { env } from '../config/env';
import { RegistrationsService } from '../registrations/registrations.service';
import type { RegistrationInput } from '../registrations/registration-rules';

/** Private Wild Card invite links. Only a hash of the token is stored; the link is shown to the admin once. */
@Injectable()
export class WildcardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly regs: RegistrationsService,
  ) {}

  private guard(p: Principal, tournamentId: string) {
    if (!can(p, 'wildcard.manage', tournamentId)) throw new ForbiddenException('You do not have permission for this tournament');
  }

  async create(p: Principal, tournamentId: string, label?: string, email?: string) {
    this.guard(p, tournamentId);
    const raw = randomToken();
    const link = `${env().WEB_URL}/wildcard#token=${raw}`;
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.tournament.findUnique({ where: { id: tournamentId } });
      if (!t) throw new NotFoundException('Tournament not found');
      const invite = await tx.wildcardInvite.create({
        data: {
          tournamentId,
          tokenHash: sha256(raw),
          label: label ?? null,
          email: email?.toLowerCase() ?? null,
          createdById: p.id,
          emailedAt: email ? new Date() : null,
        },
      });
      if (email) {
        await this.outbox.queueEmail(tx, {
          key: `wc-invite:${invite.id}`,
          to: email.toLowerCase(),
          template: 'wildcard-invite',
          payload: { tournament: t.name, link },
        });
      }
      await this.audit.log(p, { action: 'wildcard.invite_created', entity: 'wildcard_invite', entityId: invite.id, summary: label ?? email ?? '' }, tx);
      return { id: invite.id, link, emailed: !!email };
    });
  }

  async list(p: Principal, tournamentId: string) {
    this.guard(p, tournamentId);
    return this.prisma.wildcardInvite.findMany({
      where: { tournamentId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, label: true, email: true, status: true, emailedAt: true, usedAt: true, createdAt: true, team: { select: { code: true, name: true, status: true } } },
    });
  }

  async revoke(p: Principal, inviteId: string) {
    const inv = await this.prisma.wildcardInvite.findUnique({ where: { id: inviteId } });
    if (!inv) throw new NotFoundException('Invite not found');
    this.guard(p, inv.tournamentId);
    if (inv.status !== 'OPEN') throw new BadRequestException('This invite is not open');
    await this.prisma.$transaction(async (tx) => {
      await tx.wildcardInvite.update({ where: { id: inviteId }, data: { status: 'REVOKED' } });
      await this.audit.log(p, { action: 'wildcard.invite_revoked', entity: 'wildcard_invite', entityId: inviteId }, tx);
    });
    return { id: inviteId, status: 'REVOKED' };
  }

  /** Public: is this link still usable? */
  async info(raw: string) {
    const inv = await this.prisma.wildcardInvite.findUnique({
      where: { tokenHash: sha256(raw) },
      include: { tournament: { select: { name: true, slug: true, status: true, wildcardSlots: true } } },
    });
    if (!inv) return { ok: false, status: 'invalid' };
    if (inv.status !== 'OPEN') return { ok: false, status: inv.status.toLowerCase() };
    const closed = await this.prisma.stage.count({ where: { tournamentId: inv.tournamentId, wildcardsJoin: { gt: 0 } } });
    if (closed) return { ok: false, status: 'closed' };
    return { ok: true, status: 'open', tournament: { name: inv.tournament.name, slug: inv.tournament.slug } };
  }

  /** Public: register a Wild Card team with an invite. The invite row is locked so it is used once. */
  async register(raw: string, input: RegistrationInput, ip?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const found = await tx.wildcardInvite.findUnique({ where: { tokenHash: sha256(raw) }, select: { id: true } });
        if (!found) throw new BadRequestException('This invite link is not valid any more');
        await tx.$queryRaw`SELECT id FROM arena.wildcard_invites WHERE id = ${found.id} FOR UPDATE`;
        const inv = await tx.wildcardInvite.findUniqueOrThrow({ where: { id: found.id } });
        if (inv.status !== 'OPEN') throw new BadRequestException('This invite link is not valid any more');

        const team = await this.regs.createTeam(tx, inv.tournamentId, input, { entry: 'WILDCARD', source: 'invite', inviteId: inv.id, ip });
        await tx.wildcardInvite.update({ where: { id: inv.id }, data: { status: 'USED', usedAt: new Date(), teamId: team.id } });
        return team;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
