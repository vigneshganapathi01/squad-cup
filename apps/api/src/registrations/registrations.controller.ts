import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, Public, RequirePermissions, TeamOnly } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { registrationSchema, RegistrationInput } from './registration-rules';
import { RegistrationsService } from './registrations.service';

const decision = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'WITHDRAW', 'PROMOTE', 'RESTORE']),
  note: z.string().trim().max(200).optional(),
});
const statusQuery = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WAITLIST', 'WITHDRAWN']).optional() });

@Controller()
export class RegistrationsController {
  constructor(private readonly regs: RegistrationsService) {}

  /** Public team registration. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @Post('tournaments/:slug/registrations')
  register(@Param('slug') slug: string, @Body(new ZodPipe(registrationSchema)) body: RegistrationInput, @Req() req: Request) {
    return this.regs.registerPublic(slug, body, req.ip);
  }

  @RequirePermissions('registration.view')
  @Get('admin/tournaments/:tournamentId/teams')
  list(
    @CurrentPrincipal() p: Principal,
    @Param('tournamentId') tournamentId: string,
    @Query(new ZodPipe(statusQuery)) q: z.infer<typeof statusQuery>,
  ) {
    return this.regs.list(p, tournamentId, q.status);
  }

  @RequirePermissions('registration.approve')
  @Post('admin/teams/:teamId/decision')
  decide(
    @CurrentPrincipal() p: Principal,
    @Param('teamId') teamId: string,
    @Body(new ZodPipe(decision)) body: z.infer<typeof decision>,
    @Req() req: Request,
  ) {
    return this.regs.decide(p, teamId, body.action, body.note, req.ip);
  }

  @TeamOnly()
  @Get('team/me')
  me(@CurrentPrincipal() p: Principal) {
    return this.regs.myTeam(p.id);
  }
}
