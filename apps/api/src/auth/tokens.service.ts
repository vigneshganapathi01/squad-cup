import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { randomToken, sha256 } from '../common/crypto';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_DAYS = 30;

export type Subject = { type: 'staff'; userId: string } | { type: 'team'; teamId: string; tournamentId: string; managerId?: string };

export interface AccessClaims {
  sub: string;
  typ: 'staff' | 'team';
  tid?: string;
  /** The manager, when a manager is logged in. */
  mgr?: string;
}

/** Short access tokens (JWT, 15 min) + rotating refresh tokens (random, stored hashed, 30 days). */
@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  signAccess(s: Subject): string {
    const claims: AccessClaims =
      s.type === 'staff' ? { sub: s.userId, typ: 'staff' } : { sub: s.teamId, typ: 'team', tid: s.tournamentId, ...(s.managerId ? { mgr: s.managerId } : {}) };
    return this.jwt.sign(claims, { expiresIn: ACCESS_TTL_SECONDS });
  }

  verifyAccess(token: string): AccessClaims {
    return this.jwt.verify<AccessClaims>(token);
  }

  /** Starts a new refresh-token family (at login). */
  async issueRefresh(s: Subject, userAgent?: string, familyId: string = randomUUID()) {
    const raw = randomToken();
    const row = await this.prisma.refreshToken.create({
      data: {
        subjectType: s.type === 'staff' ? 'STAFF' : 'TEAM',
        userId: s.type === 'staff' ? s.userId : null,
        teamId: s.type === 'team' ? s.teamId : null,
        managerId: s.type === 'team' ? (s.managerId ?? null) : null,
        tokenHash: sha256(raw),
        familyId,
        expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
        userAgent: userAgent?.slice(0, 255),
      },
    });
    return { raw, id: row.id, expiresAt: row.expiresAt };
  }

  /**
   * Swaps a refresh token for a new pair. A token that was already rotated means it was stolen
   * or replayed: the whole family is revoked and the user must log in again.
   */
  async rotate(raw: string, userAgent?: string) {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(raw) },
      include: { team: { select: { tournamentId: true, status: true } }, user: { select: { isActive: true } } },
    });
    if (!row) throw new UnauthorizedException('Please log in again');
    if (row.revokedAt) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Please log in again');
    }
    if (row.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Please log in again');

    let subject: Subject;
    if (row.subjectType === 'STAFF') {
      if (!row.userId || !row.user?.isActive) throw new UnauthorizedException('Please log in again');
      subject = { type: 'staff', userId: row.userId };
    } else if (row.managerId) {
      // A manager keeps the team they have open, or gets another one if it was rejected or withdrawn.
      const own = await this.prisma.team.findMany({
        where: { managerId: row.managerId, status: { notIn: ['REJECTED', 'WITHDRAWN'] } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, tournamentId: true },
      });
      const t = own.find((x) => x.id === row.teamId) ?? own[0];
      if (!t) throw new UnauthorizedException('Please log in again');
      subject = { type: 'team', teamId: t.id, tournamentId: t.tournamentId, managerId: row.managerId };
    } else {
      if (!row.teamId || !row.team || ['REJECTED', 'WITHDRAWN'].includes(row.team.status)) {
        throw new UnauthorizedException('Please log in again');
      }
      subject = { type: 'team', teamId: row.teamId, tournamentId: row.team.tournamentId };
    }

    const next = await this.issueRefresh(subject, userAgent, row.familyId);
    // Only one request can rotate a token: the conditional update fails for the loser.
    const done = await this.prisma.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedBy: next.id },
    });
    if (done.count !== 1) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Please log in again');
    }
    return { subject, access: this.signAccess(subject), refresh: next };
  }

  async revoke(raw: string) {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(raw) } });
    if (row) await this.revokeFamily(row.familyId);
  }

  async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAllForTeam(teamId: string) {
    await this.prisma.refreshToken.updateMany({ where: { teamId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
