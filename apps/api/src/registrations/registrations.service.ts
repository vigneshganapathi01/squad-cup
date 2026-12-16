import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { MANAGER_SELECT, managerOf } from '../common/manager';
import { mediaPath } from '../common/media-path';
import { createPasswordLink } from '../auth/action-links';
import { can, Principal } from '../auth/principal';
import { newTeamId } from '../common/crypto';
import type { Tournament } from '../generated/prisma/client';
import { Action, buildRoster, contactErrors, decide, Entry, firstFreeSlot, holdsSlot, isActive, managerCode, MAX_MANAGER_TEAMS, RegistrationInput, Status, teamCode } from './registration-rules';
import { type RegistrationWithLogo, saveTeamLogo } from './team-logo';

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
  async registerPublic(slug: string, input: RegistrationWithLogo, ip?: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug } });
    if (!t) throw new NotFoundException('Tournament not found');
    return this.prisma.$transaction((tx) => this.createTeam(tx, t.id, input, { entry: 'SLOT', source: 'form', ip }), { isolationLevel: 'ReadCommitted' });
  }

  /**
   * Creates a team inside the caller's transaction. The tournament row is locked first, so two
   * registrations for the same tournament run one after the other (no double-booked slots).
   * The unique indexes on active UID / mobile / IGN / name / email are the final safety net.
   */
  async createTeam(tx: Tx, tournamentId: string, input: RegistrationInput & { logo?: Buffer }, o: CreateOptions) {
    await tx.$queryRaw`SELECT id FROM arena.tournaments WHERE id = ${tournamentId} FOR UPDATE`;
    const t = await tx.tournament.findUniqueOrThrow({ where: { id: tournamentId }, include: { game: true } });
    if (!o.skipOpenCheck) this.assertOpen(t, o.entry);
    if (await tx.stage.count({ where: { tournamentId, ...(o.entry === 'WILDCARD' ? { wildcardsJoin: { gt: 0 } } : {}) } })) {
      throw new BadRequestException(o.entry === 'WILDCARD' ? 'Wild Card entries are closed' : 'Registration is closed');
    }

    const [members, teams, managers] = await Promise.all([
      tx.teamMember.findMany({ where: { activeTournamentId: tournamentId }, select: { ign: true, gameUid: true, mobile: true } }),
      tx.team.findMany({ where: { tournamentId, status: ACTIVE }, select: { name: true, loginEmail: true, entry: true, activeSlotNo: true } }),
      this.managers(tx, tournamentId),
    ]);
    const check = buildRoster(
      input,
      { players: members.map((m) => ({ name: m.ign, uid: m.gameUid, mobile: m.mobile })), teamNames: teams.map((x) => x.name) },
      new RegExp(t.game.uidPattern),
    );
    if (!check.ok) throw new BadRequestException({ message: 'Please fix these problems', errors: check.errors });
    const roster = check.roster;
    const loginEmail = roster[0].email!.toLowerCase();
    const clash = contactErrors(
      { email: loginEmail, manager: input.manager, players: roster },
      teams.map((x) => x.loginEmail),
      managers,
      members.map((m) => ({ uid: m.gameUid, mobile: m.mobile })),
    );
    if (clash.length) throw new ConflictException({ message: 'Please fix these problems', errors: clash });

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
    const logoKey = input.logo ? await saveTeamLogo(tx, t.id, input.logo) : null;
    // The manager's first team makes their account; the next ones join it.
    const mi = input.manager;
    const manager = mi
      ? await tx.manager.upsert({
          where: { tournamentId_email: { tournamentId: t.id, email: mi.email } },
          update: {},
          create: { tournamentId: t.id, code: managerCode(managers.map((x) => x.code)), name: mi.name, mobile: mi.mobile, gameUid: mi.uid, email: mi.email },
        })
      : null;
    const team = await tx.team.create({
      data: {
        id: newTeamId(),
        tournamentId: t.id,
        code,
        name: input.name,
        activeName: input.name.toLowerCase(),
        logoKey,
        entry: o.entry,
        status,
        slotNo,
        activeSlotNo: slotNo,
        source: o.source,
        loginEmail,
        activeLoginEmail: loginEmail,
        managerId: manager?.id ?? null,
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
    // A manager who has a password already just logs in; the new team is in their list.
    const mLink = manager && !manager.passwordHash && !o.quiet ? await createPasswordLink(tx, 'SET_PASSWORD', { managerId: manager.id }) : null;
    if (link)
      await this.outbox.queueEmail(tx, {
        key: `registered:${team.id}`,
        to: loginEmail,
        template: 'team-registered',
        teamId: team.id,
        payload: { tournament: t.name, teamName: team.name, code, status, slotNo, link: link.url, expiresAt: link.expiresAt.toISOString() },
        managerPayload: manager ? { managerCode: manager.code, link: mLink?.url ?? null, expiresAt: mLink?.expiresAt.toISOString() ?? null } : undefined,
      });
    await this.audit.log(
      null,
      { action: 'team.registered', entity: 'team', entityId: team.id, summary: `${code} ${team.name} (${o.entry}, ${status})`, ip: o.ip },
      tx,
    );
    const mask = (email: string) => email.replace(/^(.{2}).*(@.*)$/, '$1•••$2');
    return {
      id: team.id,
      code,
      name: team.name,
      logoUrl: mediaPath(logoKey),
      entry: team.entry,
      status,
      slotNo,
      emailTo: mask(loginEmail),
      manager: manager ? { code: manager.code, emailTo: mask(manager.email), hasLogin: !!manager.passwordHash } : null,
    };
  }

  /** Every manager of the tournament, with how many active teams they have. */
  managers(tx: Tx, tournamentId: string) {
    return tx.manager
      .findMany({ where: { tournamentId }, select: { id: true, code: true, email: true, mobile: true, gameUid: true, _count: { select: { teams: { where: { status: ACTIVE } } } } } })
      .then((ms) => ms.map((m) => ({ id: m.id, code: m.code, email: m.email, mobile: m.mobile, uid: m.gameUid, teams: m._count.teams })));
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
        manager: { select: MANAGER_SELECT },
        logoKey: true,
        createdAt: true,
        decidedAt: true,
        members: { orderBy: { slot: 'asc' }, select: { slot: true, isCaptain: true, isSub: true, ign: true, gameUid: true, mobile: true, email: true } },
      },
    });
    // Never send the hash: only whether the team has set its own password.
    return rows.map(({ passwordHash, logoKey, manager, ...x }) => ({
      ...x,
      manager: managerOf(manager),
      logoUrl: mediaPath(logoKey),
      hasPassword: !!passwordHash,
    }));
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
        if (active && !isActive(team.status)) await this.checkRestore(tx, team);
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
          if (!active) await tx.refreshToken.updateMany({ where: { teamId: team.id, managerId: null, revokedAt: null }, data: { revokedAt: new Date() } }); // a manager stays logged in for their other teams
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

  /** A team that comes back must still fit the contact rules: its email may be a manager's by now, or the manager has 5 teams. */
  private async checkRestore(tx: Tx, team: { id: string; tournamentId: string; loginEmail: string; managerId: string | null }) {
    const [own, players, teams, managers] = await Promise.all([
      tx.teamMember.findMany({ where: { teamId: team.id }, orderBy: { slot: 'asc' }, select: { gameUid: true, mobile: true } }),
      tx.teamMember.findMany({ where: { activeTournamentId: team.tournamentId, teamId: { not: team.id } }, select: { gameUid: true, mobile: true } }),
      tx.team.findMany({ where: { tournamentId: team.tournamentId, status: ACTIVE, id: { not: team.id } }, select: { loginEmail: true } }),
      this.managers(tx, team.tournamentId),
    ]);
    const row = (m: { gameUid: string; mobile: string }) => ({ uid: m.gameUid, mobile: m.mobile });
    const manager = managers.find((m) => m.id === team.managerId);
    const errors = contactErrors({ email: team.loginEmail, manager, players: own.map(row) }, teams.map((x) => x.loginEmail), managers, players.map(row));
    if (manager && manager.teams >= MAX_MANAGER_TEAMS) errors.push(`One manager can have up to ${MAX_MANAGER_TEAMS} teams`);
    if (errors.length) throw new ConflictException(errors.join(' · '));
  }

  /** The logged-in team's own details. A manager also gets the list of all their teams, to switch between them. */
  async myTeam(teamId: string, managerId?: string) {
    const { manager, logoKey, ...t } = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      select: {
        id: true,
        manager: { select: { name: true, code: true } },
        code: true,
        name: true,
        logoKey: true,
        entry: true,
        status: true,
        slotNo: true,
        waOptIn: true,
        tournament: { select: { slug: true, name: true } },
        members: { orderBy: { slot: 'asc' }, select: { slot: true, isCaptain: true, isSub: true, ign: true, gameUid: true, mobile: true, email: true } },
      },
    });
    const teams = managerId
      ? await this.prisma.team.findMany({
          where: { managerId, status: ACTIVE },
          orderBy: { createdAt: 'asc' },
          select: { id: true, code: true, name: true, status: true },
        })
      : [];
    return { ...t, logoUrl: mediaPath(logoKey), manager, asManager: !!managerId, teams };
  }
}
