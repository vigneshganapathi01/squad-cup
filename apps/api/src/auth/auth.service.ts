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
    const subject = { type: 'staff' as const, userId: user.id };
    const refresh = await this.tokens.issueRefresh(subject, ua);
    return { access: this.tokens.signAccess(subject), refresh, who: { type: 'staff', name: user.name, email: user.email } };
  }

  /** Captain login with the captain email or the Team ID (e.g. FF-0001), plus the team password. */
  async teamLogin(login: string, password: string, ip?: string, ua?: string) {
    const id = login.trim();
    const byCode = /^[A-Za-z]{1,8}-\d{1,6}$/.test(id);
    const team = await this.prisma.team.findFirst({
      where: { status: ACTIVE, ...(byCode ? { code: id.toUpperCase() } : { loginEmail: id.toLowerCase() }) },
      orderBy: { createdAt: 'desc' },
    });
    if (team && isLocked(team.lockedUntil)) throw new UnauthorizedException(LOCKED);
    // A team whose password is not set yet gets the same answer as a wrong password (no account probing);
    // the login page tells first-time captains to use the emailed link or "Forgot password".
    const ok = await verifyPassword(team?.passwordHash, password);
    if (!team || !ok) {
      if (team) await this.prisma.team.update({ where: { id: team.id }, data: afterFailedLogin(team.failedLogins) });
      throw new UnauthorizedException(WRONG);
    }
    await this.prisma.team.update({ where: { id: team.id }, data: { failedLogins: 0, lockedUntil: null } });
    await this.audit.log({ type: 'team', id: team.id, tournamentId: team.tournamentId }, { action: 'auth.team_login', entity: 'team', entityId: team.id, ip });
    const subject = { type: 'team' as const, teamId: team.id, tournamentId: team.tournamentId };
    const refresh = await this.tokens.issueRefresh(subject, ua);
    return { access: this.tokens.signAccess(subject), refresh, who: { type: 'team', code: team.code, name: team.name } };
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
        await tx.refreshToken.updateMany({ where: { teamId: t.teamId, revokedAt: null }, data: { revokedAt: now } });
        await this.audit.log(null, { action: 'auth.team_password_set', entity: 'team', entityId: t.teamId }, tx);
        return { kind: 'team' as const };
      }
      if (t.userId) {
        await tx.user.update({ where: { id: t.userId }, data: { passwordHash: hash, failedLogins: 0, lockedUntil: null } });
        await tx.refreshToken.updateMany({ where: { userId: t.userId, revokedAt: null }, data: { revokedAt: now } });
        await this.audit.log(null, { action: 'auth.staff_password_set', entity: 'user', entityId: t.userId }, tx);
        return { kind: 'staff' as const };
      }
      throw new BadRequestException('This link is not valid.');
    });
  }

  /**
   * Tells the visitor if the email is a captain's (owner's decision, 16 Dec 2026), so a typo is noticed at once.
   * The limit of 5 tries a minute per visitor (auth.controller) slows down guessing. At most one email per 10 minutes.
   */
  async teamForgotPassword(email: string) {
    const team = await this.prisma.team.findFirst({
      where: { status: ACTIVE, loginEmail: email.trim().toLowerCase() },
      orderBy: { createdAt: 'desc' },
    });
    if (!team) return { ok: false, message: 'Sorry, this email is not registered as a captain. Use the captain email from your registration.' };
    const recent = await this.prisma.actionToken.findFirst({
      where: { teamId: team.id, kind: 'RESET_PASSWORD', createdAt: { gt: new Date(Date.now() - 10 * 60_000) } },
    });
    if (recent) return { ok: true, message: 'A reset link was already sent to your registered email. Check your inbox and spam. You can ask for a new one after 10 minutes.' };
    await this.prisma.$transaction(async (tx) => {
      const link = await createPasswordLink(tx, 'RESET_PASSWORD', { teamId: team.id });
      await this.outbox.queueEmail(tx, {
        key: `reset:${link.id}`,
        to: team.loginEmail,
        template: 'reset-password',
        payload: { teamName: team.name, code: team.code, link: link.url, expiresAt: link.expiresAt.toISOString() },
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
