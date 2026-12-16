import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { mediaPath } from '../common/media-path';
import { createPasswordLink } from '../auth/action-links';
import { can, Principal } from '../auth/principal';
import { buildRoster, CleanPlayer, contactErrors, isActive, RegistrationInput, registrationSchema } from './registration-rules';
import { saveTeamLogo } from './team-logo';
import { RegistrationsService } from './registrations.service';

const ACTIVE = { notIn: ['REJECTED', 'WITHDRAWN'] as ('REJECTED' | 'WITHDRAWN')[] };
/** Brevo free plan: 300 emails a day. One bulk send never queues more than this. */
const MAX_BULK_LOGINS = 300;

export interface SubInput {
  slot: number;
  ign: string;
  uid: string;
  mobile: string;
  email?: string;
  reason?: string;
}

/**
 * Admin and team tools ported from the demo site (app.js): approve all pending, delete a team, resend
 * login emails, edit a squad (team before approval, admin any time) and substitute requests.
 */
@Injectable()
export class TeamToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly regs: RegistrationsService,
  ) {}

  private need(p: Principal, perm: string, tournamentId: string) {
    if (!can(p, perm, tournamentId)) throw new ForbiddenException('You do not have permission for this tournament');
  }

  private async teamOf(teamId: string) {
    const t = await this.prisma.team.findUnique({ where: { id: teamId }, select: { id: true, tournamentId: true } });
    if (!t) throw new NotFoundException('Team not found');
    return t;
  }

  // ───────────── Approve all pending (demo approveAll) ─────────────

  async approveAllPending(p: Principal, tournamentId: string, ip?: string) {
    this.need(p, 'registration.approve', tournamentId);
    const pending = await this.prisma.team.findMany({
      where: { tournamentId, status: 'PENDING' },
      orderBy: [{ slotNo: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, code: true, name: true },
    });
    let approved = 0;
    const failed: string[] = [];
    for (const t of pending) {
      try {
        await this.regs.decide(p, t.id, 'APPROVE', undefined, ip);
        approved++;
      } catch (e) {
        failed.push(`${t.code} ${t.name}: ${e instanceof Error ? e.message : 'failed'}`);
      }
    }
    return { approved, failed };
  }

  // ───────────── Import teams from a Google Form CSV (demo "Import Google Form CSV") ─────────────

  /** Each row is checked with the same rules as the form; bad rows are skipped and listed. */
  async importTeams(p: Principal, tournamentId: string, rows: Array<{ row: number; team: unknown }>, ip?: string) {
    this.need(p, 'registration.approve', tournamentId);
    let imported = 0;
    const skipped: string[] = [];
    for (const r of rows) {
      const parsed = registrationSchema.safeParse(r.team);
      if (!parsed.success) {
        skipped.push(`Row ${r.row}: ${parsed.error.issues[0]?.message ?? 'not valid'}`);
        continue;
      }
      try {
        await this.prisma.$transaction(
          (tx) => this.regs.createTeam(tx, tournamentId, parsed.data, { entry: 'SLOT', source: 'import', ip, skipOpenCheck: true }),
          { isolationLevel: 'ReadCommitted' },
        );
        imported++;
      } catch (e) {
        const body = (e as { getResponse?: () => unknown }).getResponse?.() as { errors?: string[] } | undefined;
        const why = body?.errors?.[0] ?? (e instanceof Error ? e.message : 'failed');
        skipped.push(`Row ${r.row}: ${why}`);
      }
    }
    await this.audit.log(p, {
      action: 'team.imported',
      entity: 'tournament',
      entityId: tournamentId,
      summary: `${imported} teams imported, ${skipped.length} skipped`,
      ip,
    });
    return { imported, skipped };
  }

  // ───────────── Delete a team for good (demo deleteTeam) ─────────────

  async deleteTeam(p: Principal, teamId: string, ip?: string) {
    const { tournamentId } = await this.teamOf(teamId);
    this.need(p, 'tournament.manage', tournamentId);
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { id: true, code: true, name: true, status: true, logoKey: true, managerId: true, _count: { select: { groupEntries: true, results: true } } },
      });
      // Group places, results, check-ins, complaints, tokens and requests go with it (ON DELETE CASCADE).
      await tx.team.delete({ where: { id: teamId } });
      if (t.logoKey) await tx.media.deleteMany({ where: { id: t.logoKey } });
      // A manager without any team left is gone too, so a wrong mobile or email can be registered again correctly.
      if (t.managerId) await tx.manager.deleteMany({ where: { id: t.managerId, teams: { none: {} } } });
      await this.audit.log(
        p,
        {
          action: 'team.deleted',
          entity: 'team',
          entityId: teamId,
          summary: `${t.code} ${t.name} (${t.status}; ${t._count.groupEntries} group places, ${t._count.results} results)`,
          ip,
        },
        tx,
      );
      return { deleted: true, code: t.code, name: t.name };
    });
  }

  // ───────────── Login emails (demo sendLogin / sendLoginsMissing) ─────────────

  private async queueLogin(tx: Tx, teamId: string) {
    const team = await tx.team.findUniqueOrThrow({ where: { id: teamId }, include: { tournament: true } });
    const link = await createPasswordLink(tx, 'SET_PASSWORD', { teamId: team.id });
    await this.outbox.queueEmail(tx, {
      key: `login:${team.id}:${link.id}`,
      to: team.loginEmail,
      template: 'set-password',
      payload: { tournament: team.tournament.name, teamName: team.name, code: team.code, link: link.url, expiresAt: link.expiresAt.toISOString() },
    });
    return team;
  }

  /** A new link for the manager's own login (Manager ID or email + password). */
  private async queueManagerLogin(tx: Tx, managerId: string) {
    const m = await tx.manager.findUniqueOrThrow({ where: { id: managerId }, include: { tournament: { select: { name: true } } } });
    const link = await createPasswordLink(tx, 'SET_PASSWORD', { managerId });
    await this.outbox.queueEmail(tx, {
      key: `login:${m.id}:${link.id}`,
      to: m.email,
      template: 'set-password',
      payload: { tournament: m.tournament.name, managerCode: m.code, link: link.url, expiresAt: link.expiresAt.toISOString() },
    });
    return m;
  }

  async sendLogin(p: Principal, teamId: string, ip?: string) {
    const { tournamentId } = await this.teamOf(teamId);
    this.need(p, 'registration.approve', tournamentId);
    return this.prisma.$transaction(async (tx) => {
      const peek = await tx.team.findUniqueOrThrow({ where: { id: teamId }, select: { managerId: true } });
      const manager = peek.managerId ? await this.queueManagerLogin(tx, peek.managerId) : null;
      const team = await this.queueLogin(tx, teamId);
      const to = [manager?.email, team.loginEmail].filter(Boolean).join(' and ');
      await this.audit.log(
        p,
        { action: 'team.login_sent', entity: 'team', entityId: teamId, summary: `${team.code} ${team.name} → ${to}`, ip },
        tx,
      );
      return { to };
    });
  }

  /** Every manager and active team that has not set a password yet (managers first). */
  async sendMissingLogins(p: Principal, tournamentId: string, ip?: string) {
    this.need(p, 'registration.approve', tournamentId);
    const teams = await this.prisma.team.findMany({
      where: { tournamentId, status: ACTIVE, passwordHash: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const managers = await this.prisma.manager.findMany({
      where: { tournamentId, passwordHash: null, teams: { some: { status: ACTIVE } } },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const wanted = [...managers.map((m) => ({ id: m.id, manager: true })), ...teams.map((t) => ({ id: t.id, manager: false }))];
    const ids = wanted.slice(0, MAX_BULK_LOGINS);
    for (const x of ids) await this.prisma.$transaction(async (tx) => void (x.manager ? await this.queueManagerLogin(tx, x.id) : await this.queueLogin(tx, x.id)));
    await this.audit.log(p, { action: 'team.logins_sent', entity: 'tournament', entityId: tournamentId, summary: `${ids.length} login emails queued`, ip });
    return { queued: ids.length, left: wanted.length - ids.length };
  }

  // ───────────── Squad edit (team before approval, admin any time) ─────────────

  /**
   * Checks the new roster against every other active team, then writes it slot by slot. Members are
   * updated in place (not deleted), so match results that point at a player stay linked.
   */
  private async saveRoster(tx: Tx, teamId: string, input: RegistrationInput, renameAllowed: boolean) {
    await tx.$queryRaw`SELECT id FROM arena.teams WHERE id = ${teamId} FOR UPDATE`;
    const team = await tx.team.findUniqueOrThrow({ where: { id: teamId }, include: { tournament: { include: { game: true } }, members: true, manager: true } });
    const name = renameAllowed ? input.name : team.name;
    // Only the admin (who may rename) can change a manager's details; a captain's team stays a captain's team.
    const old = team.manager ? { name: team.manager.name, mobile: team.manager.mobile, uid: team.manager.gameUid, email: team.manager.email } : undefined;
    const manager = old && (renameAllowed && input.manager ? input.manager : old);
    const [members, teams, managers] = await Promise.all([
      tx.teamMember.findMany({ where: { activeTournamentId: team.tournamentId, teamId: { not: teamId } }, select: { ign: true, gameUid: true, mobile: true } }),
      tx.team.findMany({ where: { tournamentId: team.tournamentId, status: ACTIVE, id: { not: teamId } }, select: { name: true, loginEmail: true } }),
      this.regs.managers(tx, team.tournamentId),
    ]);
    const check = buildRoster(
      { ...input, name, manager },
      { players: members.map((m) => ({ name: m.ign, uid: m.gameUid, mobile: m.mobile })), teamNames: teams.map((x) => x.name) },
      new RegExp(team.tournament.game.uidPattern),
    );
    if (!check.ok) throw new BadRequestException({ message: 'Please fix these problems', errors: check.errors });
    const loginEmail = check.roster[0].email!.toLowerCase();
    const active = isActive(team.status);
    const clash = contactErrors(
      { email: loginEmail, manager: manager && { ...manager, id: team.managerId! }, players: check.roster },
      teams.map((x) => x.loginEmail),
      managers,
      members.map((m) => ({ uid: m.gameUid, mobile: m.mobile })),
    );
    if (clash.length) throw new ConflictException({ message: 'Please fix these problems', errors: clash });

    await this.writeRoster(tx, team, check.roster);
    if (team.manager && manager && manager !== old) {
      await tx.manager.update({ where: { id: team.manager.id }, data: { name: manager.name, mobile: manager.mobile, gameUid: manager.uid, email: manager.email } });
      await this.outbox.managerChanged(tx, team, team.manager, manager);
    }
    await tx.team.update({
      where: { id: teamId },
      data: { name, activeName: active ? name.toLowerCase() : null, loginEmail, activeLoginEmail: active ? loginEmail : null },
    });
    const cap = team.members.find((m) => m.isCaptain);
    if (active) await this.outbox.loginChanged(tx, team, { email: team.loginEmail, mobile: cap?.mobile, ign: cap?.ign });
    return { team, before: team.members.map((m) => `${m.slot}:${m.ign}`).join(', '), after: check.roster.map((m) => `${m.slot}:${m.ign}`).join(', ') };
  }

  private async writeRoster(
    tx: Tx,
    team: { id: string; tournamentId: string; status: string; members: Array<{ id: string; slot: number }> },
    roster: CleanPlayer[],
  ) {
    const active = isActive(team.status as 'PENDING');
    // Step 1: free the "used once per tournament" keys, so players can swap slots without a clash.
    await tx.teamMember.updateMany({ where: { teamId: team.id }, data: { activeTournamentId: null, activeIgn: null } });
    for (const p of roster) {
      const data = {
        isCaptain: p.isCaptain,
        isSub: p.isSub,
        ign: p.ign,
        gameUid: p.uid,
        mobile: p.mobile,
        email: p.email ?? null,
        activeTournamentId: active ? team.tournamentId : null,
        activeIgn: active ? p.ign.toLowerCase() : null,
      };
      const old = team.members.find((m) => m.slot === p.slot);
      if (old) await tx.teamMember.update({ where: { id: old.id }, data });
      else await tx.teamMember.create({ data: { ...data, teamId: team.id, tournamentId: team.tournamentId, slot: p.slot } });
    }
    const keep = new Set(roster.map((p) => p.slot));
    const gone = team.members.filter((m) => !keep.has(m.slot)).map((m) => m.id);
    if (gone.length) await tx.teamMember.deleteMany({ where: { id: { in: gone } } });
  }

  /** The team edits its own players while it is still pending or waitlisted (demo squadEdit). */
  async teamEditSquad(teamId: string, input: RegistrationInput) {
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.team.findUniqueOrThrow({ where: { id: teamId }, select: { status: true } });
      if (t.status !== 'PENDING' && t.status !== 'WAITLIST') {
        throw new BadRequestException('Your team is approved, so players are locked. Ask for a substitute instead.');
      }
      const r = await this.saveRoster(tx, teamId, input, false);
      await this.audit.log(
        { type: 'team', id: teamId, tournamentId: r.team.tournamentId },
        { action: 'team.squad_edited', entity: 'team', entityId: teamId, summary: `${r.team.code} ${r.team.name}`, before: r.before, after: r.after },
        tx,
      );
      return { saved: true };
    });
  }

  /** The team changes its logo until it is approved. An approved team without a logo can still add one, once. */
  async teamSetLogo(teamId: string, logo: Buffer) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM arena.teams WHERE id = ${teamId} FOR UPDATE`;
      const t = await tx.team.findUniqueOrThrow({ where: { id: teamId }, select: { status: true, logoKey: true, tournamentId: true, code: true, name: true } });
      if (!isActive(t.status)) throw new BadRequestException('Your team is not in the tournament, so the logo cannot be changed.');
      if (t.status === 'APPROVED' && t.logoKey) throw new BadRequestException('Your team is approved, so the logo is locked. Ask the organiser.');
      const logoKey = await saveTeamLogo(tx, t.tournamentId, logo);
      await tx.team.update({ where: { id: teamId }, data: { logoKey } });
      if (t.logoKey) await tx.media.deleteMany({ where: { id: t.logoKey } });
      await this.audit.log(
        { type: 'team', id: teamId, tournamentId: t.tournamentId },
        { action: 'team.logo_updated', entity: 'team', entityId: teamId, summary: `${t.code} ${t.name}` },
        tx,
      );
      return { logoUrl: mediaPath(logoKey) };
    });
  }

  /** The admin edits a team's name and players at any time (demo #/admin/team/<id>). */
  async adminEditTeam(p: Principal, teamId: string, input: RegistrationInput, ip?: string) {
    const { tournamentId } = await this.teamOf(teamId);
    this.need(p, 'registration.approve', tournamentId);
    return this.prisma.$transaction(async (tx) => {
      const r = await this.saveRoster(tx, teamId, input, true);
      await this.audit.log(
        p,
        { action: 'team.edited', entity: 'team', entityId: teamId, summary: `${r.team.code} ${input.name}`, before: r.before, after: r.after, ip },
        tx,
      );
      return { saved: true };
    });
  }

  // ───────────── Substitute requests (demo subreq / subDecide) ─────────────

  async requestSub(teamId: string, s: SubInput) {
    return this.prisma.$transaction(async (tx) => {
      const team = await tx.team.findUniqueOrThrow({
        where: { id: teamId },
        include: { members: { orderBy: { slot: 'asc' } }, tournament: { include: { game: true } } },
      });
      if (team.status !== 'APPROVED') throw new BadRequestException('Substitute requests open once your team is approved. Until then, edit your players.');
      const open = await tx.substituteRequest.count({ where: { teamId, status: 'PENDING' } });
      if (open >= 3) throw new BadRequestException('You already have 3 open requests. Wait for the organiser.');
      if (s.slot === 1 && !s.email) throw new BadRequestException('The new captain needs an email: it becomes your team login.');
      await this.checkSwap(tx, team, s);
      const r = await tx.substituteRequest.create({
        data: { teamId, slot: s.slot, ign: s.ign.trim(), gameUid: s.uid.trim(), mobile: s.mobile, email: s.email ?? null, reason: s.reason?.trim() || null },
      });
      const out = team.members.find((m) => m.slot === s.slot);
      await this.audit.log(
        { type: 'team', id: teamId, tournamentId: team.tournamentId },
        {
          action: 'substitute.requested',
          entity: 'team',
          entityId: teamId,
          summary: `${team.code} ${team.name}: ${out?.ign ?? 'Player ' + s.slot} → ${s.ign}`,
        },
        tx,
      );
      return { id: r.id };
    });
  }

  /** The roster after the swap, checked with the same rules as registration. */
  private async checkSwap(
    tx: Tx,
    team: {
      id: string;
      tournamentId: string;
      name: string;
      tournament: { game: { uidPattern: string } };
      members: Array<{ slot: number; isSub: boolean; ign: string; gameUid: string; mobile: string; email: string | null }>;
    },
    s: SubInput,
  ) {
    if (!(s.slot >= 1 && s.slot <= 4)) throw new BadRequestException('Choose the player who leaves');
    const main = team.members.filter((m) => !m.isSub);
    const players = main.map((m) =>
      m.slot === s.slot
        ? { ign: s.ign, uid: s.uid, mobile: s.mobile, email: s.email }
        : { ign: m.ign, uid: m.gameUid, mobile: m.mobile, email: m.email ?? undefined },
    );
    // The registered substitute stays, unless they are the one coming in.
    const sub = team.members.find((m) => m.isSub && m.gameUid !== s.uid.trim());
    const input: RegistrationInput = {
      name: team.name,
      players,
      sub: sub ? { ign: sub.ign, uid: sub.gameUid, mobile: sub.mobile, email: sub.email ?? undefined } : undefined,
    };
    const others = await tx.teamMember.findMany({
      where: { activeTournamentId: team.tournamentId, teamId: { not: team.id } },
      select: { ign: true, gameUid: true, mobile: true },
    });
    const check = buildRoster(
      input,
      { players: others.map((m) => ({ name: m.ign, uid: m.gameUid, mobile: m.mobile })), teamNames: [] },
      new RegExp(team.tournament.game.uidPattern),
    );
    if (!check.ok)
      throw new BadRequestException({ message: 'Please fix these problems', errors: check.errors.map((e) => e.replace(`Player ${s.slot}:`, 'New player:')) });
    if (await tx.manager.count({ where: { tournamentId: team.tournamentId, OR: [{ gameUid: s.uid.trim() }, { mobile: s.mobile }] } }))
      throw new BadRequestException('New player: this UID or mobile number belongs to a team manager');
    if (s.slot === 1 && s.email && (await tx.manager.count({ where: { tournamentId: team.tournamentId, email: s.email.toLowerCase() } })))
      throw new BadRequestException('New player: this email belongs to a team manager');
    return check.roster;
  }

  async listSubs(p: Principal, tournamentId: string) {
    this.need(p, 'registration.view', tournamentId);
    const rows = await this.prisma.substituteRequest.findMany({
      where: { team: { tournamentId } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { team: { select: { code: true, name: true, members: { select: { slot: true, ign: true } } } } },
    });
    return rows.map((r) => ({
      id: r.id,
      team: { code: r.team.code, name: r.team.name },
      slot: r.slot,
      leaves: r.team.members.find((m) => m.slot === r.slot)?.ign ?? null,
      player: { ign: r.ign, uid: r.gameUid, mobile: r.mobile, email: r.email },
      reason: r.reason,
      answer: r.answer,
      status: r.status,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
    }));
  }

  mySubs(teamId: string) {
    return this.prisma.substituteRequest.findMany({
      where: { teamId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, slot: true, ign: true, status: true, answer: true, reason: true, createdAt: true },
    });
  }

  async decideSub(p: Principal, requestId: string, approve: boolean, answer?: string, ip?: string) {
    const req = await this.prisma.substituteRequest.findUnique({
      where: { id: requestId },
      select: { teamId: true, team: { select: { tournamentId: true } } },
    });
    if (!req) throw new NotFoundException('Request not found');
    this.need(p, 'registration.approve', req.team.tournamentId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM arena.teams WHERE id = ${req.teamId} FOR UPDATE`;
      const r = await tx.substituteRequest.findUniqueOrThrow({ where: { id: requestId } });
      if (r.status !== 'PENDING') throw new BadRequestException('This request was already answered');
      const team = await tx.team.findUniqueOrThrow({
        where: { id: r.teamId },
        include: { members: { orderBy: { slot: 'asc' } }, tournament: { include: { game: true } } },
      });
      const out = team.members.find((m) => m.slot === r.slot);
      if (approve) {
        const roster = await this.checkSwap(tx, team, { slot: r.slot, ign: r.ign, uid: r.gameUid, mobile: r.mobile, email: r.email ?? undefined });
        if (r.slot === 1) {
          const email = r.email!.toLowerCase();
          const clash = await tx.team.count({ where: { tournamentId: team.tournamentId, activeLoginEmail: email, id: { not: team.id } } });
          if (clash) throw new ConflictException(`The captain email ${email} is already used by another team`);
          await tx.team.update({ where: { id: team.id }, data: { loginEmail: email, activeLoginEmail: isActive(team.status) ? email : null } });
        }
        await this.writeRoster(tx, team, roster);
        if (r.slot === 1) await this.outbox.loginChanged(tx, team, { email: team.loginEmail, mobile: out?.mobile, ign: out?.ign });
      }
      await tx.substituteRequest.update({
        where: { id: r.id },
        data: { status: approve ? 'APPROVED' : 'REJECTED', answer: answer?.trim() || null, decidedAt: new Date() },
      });
      const cap = (await this.outbox.captains(tx, [team.id])).get(team.id);
      if (cap) {
        await this.outbox.queueWhatsapp(tx, {
          teamId: team.id,
          key: `sub:${r.id}`,
          to: cap.mobile,
          template: 'substitute-update',
          payload: {
            tournamentId: team.tournamentId,
            team: team.name,
            captain: cap.captain,
            leaves: out?.ign ?? `Player ${r.slot}`,
            comesIn: r.ign,
            approved: approve,
            answer: answer?.trim() || '',
          },
        });
      }
      await this.audit.log(
        p,
        {
          action: approve ? 'substitute.approved' : 'substitute.rejected',
          entity: 'team',
          entityId: team.id,
          summary: `${team.code} ${team.name}: ${out?.ign ?? 'Player ' + r.slot} → ${r.ign}`,
          ip,
        },
        tx,
      );
      return { status: approve ? 'APPROVED' : 'REJECTED' };
    });
  }
}
