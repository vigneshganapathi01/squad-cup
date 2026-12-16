import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../auth/password';
import { can, type Principal } from '../auth/principal';
import { env } from '../config/env';
import { EmailSenderService } from '../notifications/email-sender.service';
import { OutboxService } from '../notifications/outbox.service';
import { PrismaService, type Tx } from '../prisma/prisma.service';
import { adminCode, tempPassword, type AdminChange, type AdminInput } from './staff-rules';

const SUPER = 'super_admin';
const ADMIN = 'tournament_admin';

/** Admin → Admins: the super admin gives people an admin login, changes their details and takes the access away. */
@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly emails: EmailSenderService,
  ) {}

  /** Admins are for the whole site, so a staff.manage role for one tournament only is not enough. */
  private need(p: Principal) {
    if (!can(p, 'staff.manage')) throw new ForbiddenException('Only the super admin can do this');
  }

  async list(p: Principal) {
    this.need(p);
    const rows = await this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, code: true, name: true, email: true, mobile: true, isActive: true, mustChangePassword: true, lastLoginAt: true, roles: { select: { roleId: true } } },
    });
    return rows.map(({ roles, ...u }) => ({ ...u, isSuper: roles.some((r) => r.roleId === SUPER), isMe: u.id === p.id }));
  }

  async add(p: Principal, b: AdminInput) {
    this.need(p);
    this.needEmail();
    await this.freeEmail(b.email);
    const login = await this.newPassword();
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(771217)`; // one at a time, so two admins never get the same ID
      const codes = await tx.user.findMany({ select: { code: true } });
      const u = await tx.user.create({
        data: { ...b, code: adminCode(codes.map((x) => x.code)), passwordHash: login.hash, mustChangePassword: true, roles: { create: { roleId: ADMIN } } },
      });
      await this.emailLogin(tx, u, login.plain);
      await this.audit.log(p, { action: 'admin.added', entity: 'user', entityId: u.id, summary: `${u.code} ${u.name} (${u.email})` }, tx);
    });
    return this.list(p);
  }

  async change(p: Principal, id: string, b: AdminChange) {
    const u = await this.target(p, id);
    const newEmail = b.email !== undefined && b.email !== u.email;
    if (u.isSuper && (newEmail || b.isActive === false)) throw new BadRequestException("The super admin's email and access cannot be changed here");
    const active = b.isActive ?? u.isActive;
    if (newEmail) await this.freeEmail(b.email!);
    // A new address gets a new password by email; the old address can no longer sign in.
    if (newEmail && active) this.needEmail();
    const login = newEmail ? await this.newPassword() : null;
    await this.prisma.$transaction(async (tx) => {
      const now = await tx.user.update({
        where: { id },
        data: { ...b, ...(login ? { passwordHash: login.hash, mustChangePassword: true, failedLogins: 0, lockedUntil: null } : {}) },
      });
      if (newEmail || !active) await this.signOut(tx, id);
      if (login && active) await this.emailLogin(tx, now, login.plain);
      const what = [
        ...(['name', 'email', 'mobile'] as const).filter((k) => b[k] !== undefined && b[k] !== u[k]),
        ...(active !== u.isActive ? [active ? 'access given back' : 'access stopped'] : []),
      ];
      if (what.length) await this.audit.log(p, { action: 'admin.updated', entity: 'user', entityId: id, summary: `${u.code} ${now.name}: ${what.join(', ')}` }, tx);
    });
    return this.list(p);
  }

  /** "Send new password": the old one stops working at once. */
  async sendLogin(p: Principal, id: string) {
    const u = await this.target(p, id);
    if (u.isSuper) throw new BadRequestException('The super admin uses "Forgot password?" on the staff login page');
    if (!u.isActive) throw new BadRequestException('Give this admin access again first');
    this.needEmail();
    const login = await this.newPassword();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash: login.hash, mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
      await this.signOut(tx, id);
      await this.emailLogin(tx, u, login.plain);
      await this.audit.log(p, { action: 'admin.password_sent', entity: 'user', entityId: id, summary: `${u.code} ${u.name}` }, tx);
    });
    return this.list(p);
  }

  private async target(p: Principal, id: string) {
    this.need(p);
    const u = await this.prisma.user.findUnique({ where: { id }, include: { roles: { select: { roleId: true } } } });
    if (!u) throw new NotFoundException('Admin not found');
    return { ...u, isSuper: u.roles.some((r) => r.roleId === SUPER) };
  }

  private needEmail() {
    if (!this.emails.enabled) throw new BadRequestException('This site cannot send emails yet, so the login details cannot be sent');
  }

  private async freeEmail(email: string) {
    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) throw new ConflictException('This email already has a staff login');
  }

  private async newPassword() {
    const plain = tempPassword();
    return { plain, hash: await hashPassword(plain) };
  }

  /** Ends every session and every password link that is still open. */
  private async signOut(tx: Tx, userId: string) {
    const now = new Date();
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    await tx.actionToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
  }

  private emailLogin(tx: Tx, u: { code: string | null; name: string; email: string }, plain: string) {
    return this.outbox.queueEmail(tx, {
      key: `admin-login:${randomUUID()}`,
      to: u.email,
      template: 'admin-login',
      payload: { name: u.name, code: u.code, email: u.email, tempPassword: plain, loginUrl: `${env().WEB_URL}/staff/login` },
    });
  }
}
