import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EmailSenderService } from '../notifications/email-sender.service';
import { OutboxService } from '../notifications/outbox.service';
import { sha256 } from '../common/crypto';
import { afterFailedLogin, hashPassword, isLocked, verifyPassword } from './password';
import { createPasswordLink } from './action-links';
import { TokensService } from './tokens.service';
import type { Principal } from './principal';

const WRONG = 'Email or password is wrong.';
const LOCKED = 'Too many wrong tries. Try again in 15 minutes.';
const ACTIVE = { notIn: ['REJECTED', 'WITHDRAWN'] as ('REJECTED' | 'WITHDRAWN')[] };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly emails: EmailSenderService,
  ) {}

  async staffLogin(email: string, password: string, ip?: string, ua?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (user && isLocked(user.lockedUntil)) throw new UnauthorizedException(LOCKED);
    const ok = await verifyPassword(user?.isActive ? user.passwordHash : null, password);
    if (!user || !ok) {
      if (user) await this.prisma.user.update({ where: { id: user.id }, data: afterFailedLogin(user.failedLogins) });
      await this.audit.log(null, { action: 'auth.staff_login_failed', summary: email.slice(0, 100), ip });
      throw new UnauthorizedException(WRONG);
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    if (user.mustChangePassword) {
      // The emailed password opens no session: it only leads to choosing their own (30 minutes to do it).
      const link = await this.prisma.$transaction((tx) => createPasswordLink(tx, 'SET_PASSWORD', { userId: user.id }, 30 * 60_000));
      return { setPassword: link.token };
    }
    const subject = { type: 'staff' as const, userId: user.id };
    const refresh = await this.tokens.issueRefresh(subject, ua);
    return { access: this.tokens.signAccess(subject), refresh, who: { type: 'staff', name: user.name, email: user.email } };
  }

  /** Finds the login by email, Team ID (FF-0001) or Manager ID (MG-0001). An email in two tournaments means the newest. */
  private async findLogin(login: string) {
    const id = login.trim();
    const byCode = /^[A-Za-z]{1,8}-\d{1,6}$/.test(id);
    const [team, manager] = await Promise.all([
      this.prisma.team.findFirst({
        where: { status: ACTIVE, ...(byCode ? { code: id.toUpperCase() } : { loginEmail: id.toLowerCase() }) },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.manager.findFirst({
        where: { teams: { some: { status: ACTIVE } }, ...(byCode ? { code: id.toUpperCase() } : { email: id.toLowerCase() }) },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return manager && (!team || manager.createdAt > team.createdAt) ? { manager, team: null } : { manager: null, team };
  }

  /**
   * My Team login. A captain uses the captain's email or Team ID with the team password; a manager uses their own email
   * or Manager ID with their own password and can open all their teams.
   */
  async teamLogin(login: string, password: string, ip?: string, ua?: string) {
    const { manager, team: own } = await this.findLogin(login);
    const account = manager ?? own;
    if (account && isLocked(account.lockedUntil)) throw new UnauthorizedException(LOCKED);
    // A login whose password is not set yet gets the same answer as a wrong password (no account probing);
    // the login page tells first-time captains to use the emailed link or "Forgot password".
    const ok = await verifyPassword(account?.passwordHash, password);
    const save = (data: { failedLogins: number; lockedUntil: Date | null }) =>
      manager ? this.prisma.manager.update({ where: { id: manager.id }, data }) : this.prisma.team.update({ where: { id: own!.id }, data });
    if (!account || !ok) {
      if (account) await save(afterFailedLogin(account.failedLogins));
      throw new UnauthorizedException(WRONG);
    }
    await save({ failedLogins: 0, lockedUntil: null });
    const team = own ?? (await this.prisma.team.findFirstOrThrow({ where: { managerId: manager!.id, status: ACTIVE }, orderBy: { createdAt: 'asc' } }));
    const who = { type: 'team' as const, id: team.id, tournamentId: team.tournamentId, managerId: manager?.id };
    await this.audit.log(who, { action: 'auth.team_login', entity: 'team', entityId: team.id, summary: manager ? `Manager ${manager.code} ${manager.name}` : undefined, ip });
    return this.openTeam(team, manager?.id, ua);
  }

  private async openTeam(team: { id: string; tournamentId: string; code: string; name: string }, managerId?: string, ua?: string) {
    const subject = { type: 'team' as const, teamId: team.id, tournamentId: team.tournamentId, managerId };
    const refresh = await this.tokens.issueRefresh(subject, ua);
    return { access: this.tokens.signAccess(subject), refresh, who: { type: 'team', code: team.code, name: team.name } };
  }

  /** A logged-in manager opens another of their own teams. The old session ends and a new one starts for that team. */
  async switchTeam(p: Principal, teamId: string, oldRefresh?: string, ua?: string) {
    const managerId = p.type === 'team' ? p.managerId : undefined;
    const next = managerId ? await this.prisma.team.findFirst({ where: { id: teamId, managerId, status: ACTIVE } }) : null;
    if (!next) throw new BadRequestException('This is not one of your teams');
    const r = await this.openTeam(next, managerId, ua);
    if (oldRefresh) await this.tokens.revoke(oldRefresh);
    return r;
  }

  /** Sets a password from a one-time emailed link (first time or reset). Logs out every other session. */
  async setPassword(rawToken: string, password: string) {
    const now = new Date();
    const hash = await hashPassword(password);
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.actionToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
      if (!t || t.usedAt || t.expiresAt <= now) throw new BadRequestException('This link has expired. Ask for a new one.');
      const used = await tx.actionToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: now } });
      if (used.count !== 1) throw new BadRequestException('This link has already been used.');
      if (t.teamId) {
        const team = await tx.team.findUniqueOrThrow({ where: { id: t.teamId }, select: { name: true, loginEmail: true, passwordHash: true, tournament: { select: { name: true } } } });
        await tx.team.update({ where: { id: t.teamId }, data: { passwordHash: hash, failedLogins: 0, lockedUntil: null } });
        // Not for the first password: the captain has just registered and set it.
        if (team.passwordHash)
          await this.outbox.queueEmail(tx, {
            key: `password-changed:${t.id}`,
            to: team.loginEmail,
            template: 'password-changed',
            teamId: t.teamId,
            payload: { tournament: team.tournament.name, team: team.name, at: now.toISOString() },
          });
        await tx.refreshToken.updateMany({ where: { teamId: t.teamId, managerId: null, revokedAt: null }, data: { revokedAt: now } });
        await this.audit.log(null, { action: 'auth.team_password_set', entity: 'team', entityId: t.teamId }, tx);
        return { kind: 'team' as const };
      }
      if (t.managerId) {
        const m = await tx.manager.findUniqueOrThrow({ where: { id: t.managerId } });
        await tx.manager.update({ where: { id: m.id }, data: { passwordHash: hash, failedLogins: 0, lockedUntil: null } });
        if (m.passwordHash)
          await this.outbox.queueEmail(tx, { key: `password-changed:${t.id}`, to: m.email, template: 'password-changed', payload: { managerCode: m.code, at: now.toISOString() } });
        await tx.refreshToken.updateMany({ where: { managerId: m.id, revokedAt: null }, data: { revokedAt: now } });
        await this.audit.log(null, { action: 'auth.manager_password_set', entity: 'manager', entityId: m.id, summary: m.code }, tx);
        return { kind: 'team' as const };
      }
      if (t.userId) {
        await tx.user.update({ where: { id: t.userId }, data: { passwordHash: hash, mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
        await tx.refreshToken.updateMany({ where: { userId: t.userId, revokedAt: null }, data: { revokedAt: now } });
        await this.audit.log(null, { action: 'auth.staff_password_set', entity: 'user', entityId: t.userId }, tx);
        return { kind: 'staff' as const };
      }
      throw new BadRequestException('This link is not valid.');
    });
  }

  /**
   * Tells the visitor if the email is a captain's or manager's (owner's decision, 16 Dec 2026), so a typo is noticed at once.
   * The limit of 5 tries a minute per visitor (auth.controller) slows down guessing. At most one email per 10 minutes.
   */
  async teamForgotPassword(email: string) {
    const { manager, team } = await this.findLogin(email);
    const account = manager ?? team;
    if (!account) return { ok: false, message: 'Sorry, this email is not registered as a captain or manager. Use the email from your registration.' };
    const owner = manager ? { managerId: manager.id } : { teamId: account.id };
    const recent = await this.prisma.actionToken.findFirst({
      where: { ...owner, kind: 'RESET_PASSWORD', createdAt: { gt: new Date(Date.now() - 10 * 60_000) } },
    });
    if (recent) return { ok: true, message: 'A reset link was already sent to your registered email. Check your inbox and spam. You can ask for a new one after 10 minutes.' };
    await this.prisma.$transaction(async (tx) => {
      const link = await createPasswordLink(tx, 'RESET_PASSWORD', owner);
      await this.outbox.queueEmail(tx, {
        key: `reset:${link.id}`,
        to: manager ? manager.email : team!.loginEmail,
        template: 'reset-password',
        payload: { ...(manager ? { managerCode: manager.code } : { teamName: team!.name, code: team!.code }), link: link.url, expiresAt: link.expiresAt.toISOString() },
      });
    });
    return { ok: true, message: 'The reset link will be sent to your registered email. It works for 2 hours. Check spam too.' };
  }

  /**
   * One answer for every email, so it cannot be used to find out who is staff. At most one link per 10 minutes.
   * With email off nothing is queued (the link would be dead by the time it went out) and the page says so.
   */
  async staffForgotPassword(email: string, ip?: string) {
    if (!this.emails.enabled) return { message: 'This site cannot send emails yet, so no reset link was sent. The site owner can make one with the recovery command.' };
    const answer = { message: 'If that email belongs to a staff member, a reset link is on its way. It works for 2 hours. Check spam too.' };
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user?.isActive) return answer;
    const recent = await this.prisma.actionToken.findFirst({
      where: { userId: user.id, kind: 'RESET_PASSWORD', createdAt: { gt: new Date(Date.now() - 10 * 60_000) } },
    });
    if (recent) return answer;
    await this.prisma.$transaction(async (tx) => {
      const link = await createPasswordLink(tx, 'RESET_PASSWORD', { userId: user.id });
      await this.outbox.queueEmail(tx, {
        key: `staff-reset:${link.id}`,
        to: user.email,
        template: 'staff-reset-password',
        payload: { name: user.name, link: link.url, expiresAt: link.expiresAt.toISOString() },
      });
      await this.audit.log(null, { action: 'auth.staff_reset_requested', entity: 'user', entityId: user.id, ip }, tx);
    });
    return answer;
  }

  async me(p: Principal) {
    if (p.type === 'team') {
      const t = await this.prisma.team.findUniqueOrThrow({
        where: { id: p.id },
        select: { id: true, code: true, name: true, status: true, entry: true, slotNo: true, tournament: { select: { slug: true, name: true } } },
      });
      return { type: 'team', team: t };
    }
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: p.id }, select: { id: true, name: true, email: true } });
    return { type: 'staff', user: u, permissions: [...p.grants.keys()].sort() };
  }
}
