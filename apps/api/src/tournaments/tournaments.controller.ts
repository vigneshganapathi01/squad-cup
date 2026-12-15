import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, Public, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { TournamentsService } from './tournaments.service';

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lower-case letters, numbers and dashes').min(3).max(40);
const createSchema = z.object({
  gameId: z.string().min(1).max(40),
  slug,
  name: z.string().trim().min(3).max(120),
  organiser: z.string().trim().max(120).optional(),
  capacity: z.number().int(),
  wildcardSlots: z.number().int().min(0).max(500).optional(),
  codePrefix: z.string().trim().regex(/^[A-Za-z]{1,8}$/).optional(),
  prizePool: z.string().trim().max(80).optional(),
});
const patchSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    organiser: z.string().trim().max(120).nullable(),
    status: z.enum(['DRAFT', 'REGISTRATION', 'RUNNING', 'FINISHED', 'ARCHIVED']),
    capacity: z.number().int(),
    wildcardSlots: z.number().int().min(0).max(500),
    regOpen: z.boolean(),
    regOpensAt: z.coerce.date().nullable(),
    regClosesAt: z.coerce.date().nullable(),
    startsAt: z.coerce.date().nullable(),
    prizePool: z.string().trim().max(80).nullable(),
    rules: z.string().max(20000).nullable(),
    rulesMatch: z.string().max(4000).nullable(),
    rulesFair: z.string().max(4000).nullable(),
    notifyPaused: z.boolean(),
  })
  .partial()
  .strict();

@Controller()
export class TournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  @Public()
  @Get('tournaments/:slug')
  info(@Param('slug') s: string) {
    return this.tournaments.publicInfo(s);
  }

  @Public()
  @Get('tournaments/:slug/teams')
  teams(@Param('slug') s: string) {
    return this.tournaments.publicTeams(s);
  }

  @Get('admin/tournaments')
  list(@CurrentPrincipal() p: Principal) {
    return this.tournaments.listForStaff(p);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/tournaments')
  create(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(createSchema)) b: z.infer<typeof createSchema>) {
    return this.tournaments.create(p, b);
  }

  @RequirePermissions('tournament.manage')
  @Patch('admin/tournaments/:id')
  update(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(patchSchema)) b: z.infer<typeof patchSchema>) {
    return this.tournaments.update(p, id, b);
  }
}
