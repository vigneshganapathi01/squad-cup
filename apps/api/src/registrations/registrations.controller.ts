import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, Public, RequirePermissions, TeamOnly } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { registrationSchema, RegistrationInput } from './registration-rules';
import { logoSchema, registrationWithLogoSchema, type RegistrationWithLogo } from './team-logo';
import { RegistrationsService } from './registrations.service';
import { TeamToolsService } from './team-tools.service';

const decision = z.object({ action: z.enum(['APPROVE', 'REJECT', 'WITHDRAW', 'PROMOTE', 'RESTORE']), note: z.string().trim().max(200).optional() });
const subRequest = z.object({
  slot: z.number().int().min(1).max(4),
  ign: z.string().trim().min(1, 'In Game Name is required').max(20, 'In Game Name is too long (max 20 characters)'),
  uid: z.string().trim().min(1).max(20),
  mobile: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Mobile must be 10 digits starting 6–9'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(191)
    .regex(/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/, 'Email is not valid')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  reason: z.string().trim().max(255).optional(),
});
const importSchema = z.object({
  rows: z
    .array(z.object({ row: z.number().int().min(1), team: z.unknown() }))
    .min(1)
    .max(500),
});
const subDecision = z.object({ approve: z.boolean(), answer: z.string().trim().max(255).optional() });
const statusQuery = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WAITLIST', 'WITHDRAWN']).optional() });

@Controller()
export class RegistrationsController {
  constructor(
    private readonly regs: RegistrationsService,
    private readonly tools: TeamToolsService,
  ) {}

  /** Public team registration. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @Post('tournaments/:slug/registrations')
  register(@Param('slug') slug: string, @Body(new ZodPipe(registrationWithLogoSchema)) body: RegistrationWithLogo, @Req() req: Request) {
    return this.regs.registerPublic(slug, body, req.ip);
  }

  @RequirePermissions('registration.view')
  @Get('admin/tournaments/:tournamentId/teams')
  list(@CurrentPrincipal() p: Principal, @Param('tournamentId') tournamentId: string, @Query(new ZodPipe(statusQuery)) q: z.infer<typeof statusQuery>) {
    return this.regs.list(p, tournamentId, q.status);
  }

  @RequirePermissions('registration.approve')
  @Post('admin/teams/:teamId/decision')
  decide(@CurrentPrincipal() p: Principal, @Param('teamId') teamId: string, @Body(new ZodPipe(decision)) body: z.infer<typeof decision>, @Req() req: Request) {
    return this.regs.decide(p, teamId, body.action, body.note, req.ip);
  }

  @TeamOnly()
  @Get('team/me')
  me(@CurrentPrincipal() p: Principal) {
    return this.regs.myTeam(p.id, p.type === 'team' ? p.managerId : undefined);
  }

  // ───────────── Team tools ported from the demo site ─────────────

  @RequirePermissions('registration.approve')
  @Post('admin/tournaments/:tournamentId/teams/approve-pending')
  approveAll(@CurrentPrincipal() p: Principal, @Param('tournamentId') tournamentId: string, @Req() req: Request) {
    return this.tools.approveAllPending(p, tournamentId, req.ip);
  }

  @RequirePermissions('registration.approve')
  @Post('admin/tournaments/:tournamentId/teams/import')
  importTeams(
    @CurrentPrincipal() p: Principal,
    @Param('tournamentId') tournamentId: string,
    @Body(new ZodPipe(importSchema)) b: z.infer<typeof importSchema>,
    @Req() req: Request,
  ) {
    return this.tools.importTeams(p, tournamentId, b.rows, req.ip);
  }

  @RequirePermissions('tournament.manage')
  @Delete('admin/teams/:teamId')
  remove(@CurrentPrincipal() p: Principal, @Param('teamId') teamId: string, @Req() req: Request) {
    return this.tools.deleteTeam(p, teamId, req.ip);
  }

  @RequirePermissions('registration.approve')
  @Patch('admin/teams/:teamId')
  adminEdit(
    @CurrentPrincipal() p: Principal,
    @Param('teamId') teamId: string,
    @Body(new ZodPipe(registrationSchema)) body: RegistrationInput,
    @Req() req: Request,
  ) {
    return this.tools.adminEditTeam(p, teamId, body, req.ip);
  }

  @RequirePermissions('registration.approve')
  @Post('admin/teams/:teamId/send-login')
  sendLogin(@CurrentPrincipal() p: Principal, @Param('teamId') teamId: string, @Req() req: Request) {
    return this.tools.sendLogin(p, teamId, req.ip);
  }

  @RequirePermissions('registration.approve')
  @Post('admin/tournaments/:tournamentId/teams/send-missing-logins')
  sendMissing(@CurrentPrincipal() p: Principal, @Param('tournamentId') tournamentId: string, @Req() req: Request) {
    return this.tools.sendMissingLogins(p, tournamentId, req.ip);
  }

  @RequirePermissions('registration.view')
  @Get('admin/tournaments/:tournamentId/substitutes')
  subs(@CurrentPrincipal() p: Principal, @Param('tournamentId') tournamentId: string) {
    return this.tools.listSubs(p, tournamentId);
  }

  @RequirePermissions('registration.approve')
  @Post('admin/substitutes/:id/decision')
  decideSub(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(subDecision)) b: z.infer<typeof subDecision>, @Req() req: Request) {
    return this.tools.decideSub(p, id, b.approve, b.answer, req.ip);
  }

  @TeamOnly()
  @Patch('team/me/squad')
  editSquad(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(registrationSchema)) body: RegistrationInput) {
    return this.tools.teamEditSquad(p.id, body);
  }

  @TeamOnly()
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @Put('team/me/logo')
  setLogo(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(z.object({ logo: logoSchema }))) b: { logo: Buffer }) {
    return this.tools.teamSetLogo(p.id, b.logo);
  }

  @TeamOnly()
  @Get('team/me/substitutes')
  mySubs(@CurrentPrincipal() p: Principal) {
    return this.tools.mySubs(p.id);
  }

  @TeamOnly()
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @Post('team/me/substitutes')
  requestSub(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(subRequest)) body: z.infer<typeof subRequest>) {
    return this.tools.requestSub(p.id, body);
  }
}
