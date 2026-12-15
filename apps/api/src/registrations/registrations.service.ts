import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { createPasswordLink } from '../auth/action-links';
import { can, Principal } from '../auth/principal';
import { newTeamId } from '../common/crypto';
import type { Tournament } from '../generated/prisma/client';
import { Action, buildRoster, decide, Entry, firstFreeSlot, holdsSlot, isActive, RegistrationInput, Status, teamCode } from './registration-rules';

const ACTIVE = { notIn: ['REJECTED', 'WITHDRAWN'] as Status[] };

export interface CreateOptions {
  entry: Entry;
  source: 'form' | 'invite' | 'admin' | 'import' | 'demo';
  inviteId?: string;
  ip?: string;
  /** Admin import / demo teams: allowed while the public form is closed (still not once stages exist). */
  skipOpenCheck?: boolean;
  /** Demo teams: no email or WhatsApp (their addresses are fake). */
  quiet?: boolean;
}

@Injectable()
export class RegistrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /** Public registration through the open form (normal slot, or waitlist when full). */
  async registerPublic(slug: string, input: RegistrationInput, ip?: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug } });
    if (!t) throw new NotFoundException('Tournament not found');
    return this.prisma.$transaction((tx) => this.createTeam(tx, t.id, input, { entry: 'SLOT', source: 'form', ip }), { isolationLevel: 'ReadCommitted' });
  }

  /**
   * Creates a team inside the caller's transaction. The tournament row is locked first, so two
   * registrations for the same tournament run one after the other (no double-booked slots).
   * The unique indexes on active UID / mobile / IGN / name / email are the final safety net.
   */
  async createTeam(tx: Tx, tournamentId: string, input: RegistrationInput, o: CreateOptions) {
    await tx.$queryRaw`SELECT id FROM arena.tournaments WHERE id = ${tournamentId} FOR UPDATE`;
    const t = await tx.tournament.findUniqueOrThrow({ where: { id: tournamentId }, include: { game: true } });
    if (!o.skipOpenCheck) this.assertOpen(t, o.entry);
    if (await tx.stage.count({ where: { tournamentId, ...(o.entry === 'WILDCARD' ? { wildcardsJoin: { gt: 0 } } : {}) } })) {
      throw new BadRequestException(o.entry === 'WILDCARD' ? 'Wild Card entries are closed' : 'Registration is closed');
    }

    const [members, teams] = await Promise.all([
      tx.teamMember.findMany({ where: { activeTournamentId: tournamentId }, select: { ign: true, gameUid: true, mobile: true } }),
      tx.team.findMany({ where: { tournamentId, status: ACTIVE }, select: { name: true, loginEmail: true, entry: true, activeSlotNo: true } }),
    ]);
    const check = buildRoster(
      input,
      { players: members.map((m) => ({ name: m.ign, uid: m.gameUid, mobile: m.mobile })), teamNames: teams.map((x) => x.name) },
      new RegExp(t.game.uidPattern),
    );
    if (!check.ok) throw new BadRequestException({ message: 'Please fix these problems', errors: check.errors });
    const roster = check.roster;
    const loginEmail = roster[0].email!.toLowerCase();
    if (teams.some((x) => x.loginEmail === loginEmail)) {
      throw new ConflictException(`The captain email ${loginEmail} is already used by another team`);
    }

    let status: Status = 'PENDING';
    let slotNo: number | null = null;
    if (o.entry === 'SLOT') {
      slotNo = firstFreeSlot(
        teams.flatMap((x) => (x.activeSlotNo ? [x.activeSlotNo] : [])),
        t.capacity,
      );
      if (slotNo === null) status = 'WAITLIST';
    } else if (teams.filter((x) => x.entry === 'WILDCARD').length >= t.wildcardSlots) {
      throw new ConflictException('All Wild Card places are taken');
    }

    await tx.tournament.update({ where: { id: t.id }, data: { nextTeamNo: { increment: 1 } } });
    const code = teamCode(t.codePrefix, t.nextTeamNo);
    const team = await tx.team.create({
      data: {
        id: newTeamId(),
        tournamentId: t.id,
        code,
        name: input.name,
        activeName: input.name.toLowerCase(),
        entry: o.entry,
        status,
        slotNo,
        activeSlotNo: slotNo,
        source: o.source,
        loginEmail,
        activeLoginEmail: loginEmail,
        waOptIn: input.waOptIn === true,
        newsOptIn: input.newsOptIn === true,
        members: {
          create: roster.map((p) => ({
            tournamentId: t.id,
            slot: p.slot,
            isCaptain: p.isCaptain,
            isSub: p.isSub,
            ign: p.ign,
            gameUid: p.uid,
            mobile: p.mobile,
            email: p.email ?? null,
            activeTournamentId: t.id,
            activeIgn: p.ign.toLowerCase(),
          })),
        },
      },
    });

    const link = o.quiet ? null : await createPasswordLink(tx, 'SET_PASSWORD', { teamId: team.id });
    if (link)
      await this.outbox.queueEmail(tx, {
        key: `registered:${team.id}`,
        to: loginEmail,
        template: 'team-registered',
        teamId: team.id,
        payload: { tournament: t.name, teamName: team.name, code, status, slotNo, link: link.url, expiresAt: link.expiresAt.toISOString() },
      });
    await this.audit.log(
      null,
      { action: 'team.registered', entity: 'team', entityId: team.id, summary: `${code} ${team.name} (${o.entry}, ${status})`, ip: o.ip },
      tx,
    );
    return { id: team.id, code, name: team.name, entry: team.entry, status, slotNo, emailTo: loginEmail.replace(/^(.{2}).*(@.*)$/, '$1•••$2') };
  }

  private assertOpen(t: Tournament, entry: Entry) {
    if (entry === 'WILDCARD') {
      if (t.status === 'FINISHED' || t.status === 'ARCHIVED') throw new BadRequestException('Wild Card entries are closed');
      return;
    }
    const now = Date.now();
    const open =
      t.regOpen && t.status === 'REGISTRATION' && (!t.regOpensAt || t.regOpensAt.getTime() <= now) && (!t.regClosesAt || t.regClosesAt.getTime() > now);
    if (!open) throw new BadRequestException('Registration is closed');
  }

  // ───────────── Admin ─────────────

  async list(p: Principal, tournamentId: string, status?: Status) {
    if (!can(p, 'registration.view', tournamentId)) throw new ForbiddenException('You do not have permission for this tournament');
    const rows = await this.prisma.team.findMany({
      where: { tournamentId, ...(status ? { status } : {}) },
      orderBy: [{ entry: 'asc' }, { slotNo: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        entry: true,
        status: true,
        slotNo: true,
        source: true,
        loginEmail: true,
        waOptIn: true,
        passwordHash: true,
        createdAt: true,
        decidedAt: true,
        members: { orderBy: { slot: 'asc' }, select: { slot: true, isCaptain: true, isSub: true, ign: true, gameUid: true, mobile: true, email: true } },
      },
    });
    // Never send the hash: only whether the team has set its own password.
    return rows.map(({ passwordHash, ...x }) => ({ ...x, hasPassword: !!passwordHash }));
  }

  /** Approve / reject / withdraw / promote / restore. Every change is audited with before and after. */
  async decide(p: Principal, teamId: string, action: Action, note?: string, ip?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const peek = await tx.team.findUnique({ where: { id: teamId }, select: { tournamentId: true } });
        if (!peek) throw new NotFoundException('Team not found');
        if (!can(p, 'registration.approve', peek.tournamentId)) throw new ForbiddenException('You do not have permission for this tournament');
        await tx.$queryRaw`SELECT id FROM arena.tournaments WHERE id = ${peek.tournamentId} FOR UPDATE`;

        const team = await tx.team.findUniqueOrThrow({ where: { id: teamId }, include: { tournament: true } });
        const d = decide({ status: team.status, entry: team.entry }, action);
        if (!d.ok) throw new BadRequestException(d.error);

        let next = d.next;
        let slotNo = team.slotNo;
        if (d.needsSlot) {
          const used = await tx.team.findMany({
            where: { tournamentId: team.tournamentId, activeSlotNo: { not: null }, id: { not: team.id } },
            select: { activeSlotNo: true },
          });
          const free = firstFreeSlot(
            used.map((u) => u.activeSlotNo!),
            team.tournament.capacity,
          );
          if (free === null) {
            if (action !== 'RESTORE') throw new ConflictException('No free slot. Reject or withdraw a team first.');
            next = 'WAITLIST';
            slotNo = null;
          } else slotNo = free;
        }
        if (d.needsWildcardPlace) {
          const wc = await tx.team.count({ where: { tournamentId: team.tournamentId, entry: 'WILDCARD', status: ACTIVE } });
          if (wc >= team.tournament.wildcardSlots) throw new ConflictException('All Wild Card places are taken');
        }

        const active = isActive(next);
        const keepSlot = holdsSlot(next, team.entry);
        const updated = await tx.team.update({
          where: { id: team.id },
          data: {
            status: next,
            slotNo: keepSlot ? slotNo : null,
            activeSlotNo: keepSlot ? slotNo : null,
            activeName: active ? team.name.toLowerCase() : null,
            activeLoginEmail: active ? team.loginEmail : null,
            decidedAt: new Date(),
          },
        });
        if (active !== isActive(team.status)) {
          const members = await tx.teamMember.findMany({ where: { teamId: team.id }, select: { id: true, ign: true } });
          for (const m of members) {
            await tx.teamMember.update({
              where: { id: m.id },
              data: { activeTournamentId: active ? team.tournamentId : null, activeIgn: active ? m.ign.toLowerCase() : null },
            });
          }
          if (!active) await tx.refreshToken.updateMany({ where: { teamId: team.id, revokedAt: null }, data: { revokedAt: new Date() } });
        }

        await this.outbox.queueEmail(tx, {
          key: `decision:${team.id}:${updated.updatedAt.getTime()}`,
          to: team.loginEmail,
          template: 'team-decision',
          teamId: team.id,
          payload: { tournament: team.tournament.name, teamName: team.name, code: team.code, status: next, slotNo: updated.slotNo, note: note ?? null },
        });
        await this.audit.log(
          p,
          {
            action: `registration.${action.toLowerCase()}`,
            entity: 'team',
            entityId: team.id,
            summary: `${team.code} ${team.name}: ${team.status} → ${next}${note ? ' · ' + note : ''}`,
            before: { status: team.status, slotNo: team.slotNo },
            after: { status: next, slotNo: updated.slotNo },
            ip,
          },
          tx,
        );
        return { id: updated.id, code: updated.code, status: updated.status, slotNo: updated.slotNo };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  /** The logged-in team's own details (captain view). */
  myTeam(teamId: string) {
    return this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      select: {
        code: true,
        name: true,
        entry: true,
        status: true,
        slotNo: true,
        waOptIn: true,
        tournament: { select: { slug: true, name: true } },
        members: { orderBy: { slot: 'asc' }, select: { slot: true, isCaptain: true, isSub: true, ign: true, gameUid: true, mobile: true, email: true } },
      },
    });
  }
}
