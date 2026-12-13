import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionId } from './permissions';
import type { Principal } from './principal';

export const IS_PUBLIC = 'isPublic';
export const PERMISSIONS_KEY = 'permissions';
export const TEAM_ONLY = 'teamOnly';

/** No login needed (a token, if sent, is still read). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Staff with every listed permission (in some tournament – services check the exact tournament). */
export const RequirePermissions = (...perms: PermissionId[]) => SetMetadata(PERMISSIONS_KEY, perms);

/** Only a logged-in team (captain). */
export const TeamOnly = () => SetMetadata(TEAM_ONLY, true);

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal | null => {
  return ctx.switchToHttp().getRequest().principal ?? null;
});
