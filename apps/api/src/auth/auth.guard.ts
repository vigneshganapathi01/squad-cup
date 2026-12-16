import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { IS_PUBLIC, PERMISSIONS_KEY, TEAM_ONLY } from './decorators';
import { buildGrants, Principal } from './principal';
import { TokensService } from './tokens.service';

/**
 * Global guard. Every route needs a valid access token unless marked @Public().
 * Staff roles/permissions are read from the database on each request (no stale permissions in tokens).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { principal?: Principal | null }>();
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const needed = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, targets) ?? [];
    const teamOnly = this.reflector.getAllAndOverride<boolean>(TEAM_ONLY, targets);

    req.principal = await this.principalFrom(req).catch(() => null);
    if (isPublic) return true;
    if (!req.principal) throw new UnauthorizedException('Please log in');

    if (teamOnly && req.principal.type !== 'team') throw new ForbiddenException('Team login needed');
    if (needed.length) {
      const p = req.principal;
      if (p.type !== 'staff' || !needed.every((perm) => p.grants.has(perm))) {
        throw new ForbiddenException('You do not have permission for this');
      }
    }
    return true;
  }

  private async principalFrom(req: Request): Promise<Principal | null> {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    const claims = this.tokens.verifyAccess(header.slice(7));

    if (claims.typ === 'team') {
      const team = await this.prisma.team.findUnique({ where: { id: claims.sub }, select: { status: true, tournamentId: true, managerId: true } });
      if (!team || ['REJECTED', 'WITHDRAWN'].includes(team.status)) return null;
      if (claims.mgr && team.managerId !== claims.mgr) return null;
      return { type: 'team', id: claims.sub, tournamentId: team.tournamentId, managerId: claims.mgr };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: {
        email: true,
        isActive: true,
        roles: { select: { tournamentId: true, role: { select: { permissions: { select: { permissionId: true } } } } } },
      },
    });
    if (!user?.isActive) return null;
    const grants = buildGrants(
      user.roles.map((r) => ({ tournamentId: r.tournamentId, permissions: r.role.permissions.map((p) => p.permissionId) })),
    );
    return { type: 'staff', id: claims.sub, email: user.email, grants };
  }
}
