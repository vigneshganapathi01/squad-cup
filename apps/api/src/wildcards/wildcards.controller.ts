import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, Public, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { registrationWithLogoSchema } from '../registrations/team-logo';
import { WildcardsService } from './wildcards.service';

const create = z.object({
  label: z.string().trim().max(80).optional(),
  email: z.string().trim().email().max(191).optional(),
});
const token = z.object({ token: z.string().min(20).max(200) });
const registerWithInvite = token.extend({ team: registrationWithLogoSchema });

// Tokens travel in the request body (not the URL), so they never appear in server logs.
@Controller()
export class WildcardsController {
  constructor(private readonly wc: WildcardsService) {}

  @RequirePermissions('wildcard.manage')
  @Post('admin/tournaments/:tournamentId/wildcard-invites')
  create(@CurrentPrincipal() p: Principal, @Param('tournamentId') tournamentId: string, @Body(new ZodPipe(create)) b: z.infer<typeof create>) {
    return this.wc.create(p, tournamentId, b.label, b.email);
  }

  @RequirePermissions('wildcard.manage')
  @Get('admin/tournaments/:tournamentId/wildcard-invites')
  list(@CurrentPrincipal() p: Principal, @Param('tournamentId') tournamentId: string) {
    return this.wc.list(p, tournamentId);
  }

  @RequirePermissions('wildcard.manage')
  @Post('admin/wildcard-invites/:id/revoke')
  @HttpCode(200)
  revoke(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.wc.revoke(p, id);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('wildcard-invites/check')
  @HttpCode(200)
  info(@Body(new ZodPipe(token)) b: z.infer<typeof token>) {
    return this.wc.info(b.token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @Post('wildcard-invites/register')
  register(@Body(new ZodPipe(registerWithInvite)) b: z.infer<typeof registerWithInvite>, @Req() req: Request) {
    return this.wc.register(b.token, b.team, req.ip);
  }
}
