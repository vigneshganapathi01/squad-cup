import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, Public, RequirePermissions, TeamOnly } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { CompetitionService } from './competition.service';

const formatSchema = z
  .object({
    path: z.array(z.number().int().min(1).max(5000)).min(1).max(20),
    wcStage: z.number().int().min(0).max(20),
    matches: z.array(z.number().int().min(1).max(30)).max(21),
    names: z.array(z.string().trim().max(40)).max(21),
    finalMode: z.enum(['normal', 'rush']),
    rushTarget: z.number().int().min(1).max(1000),
    maps: z.array(z.string().trim().min(1).max(40)).min(1).max(12),
    gapMinutes: z.number().int().min(10).max(240),
    firstTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    template: z.enum(['rbz', 'winter', 'tvk']).nullable(),
    tplCounts: z.record(
      z.string().max(10),
      z.object({ total: z.number().int().min(0).max(5000).optional(), qualified: z.number().int().min(0).max(5000).nullable().optional() }).strict(),
    ),
    capacity: z.number().int().min(2).max(5000),
    wildcardSlots: z.number().int().min(0).max(500),
    preset: z.enum(['standard', 'quick', 'long', 'rush']),
  })
  .partial()
  .strict();
const genSchema = z.object({ mode: z.enum(['sequential', 'seeded', 'random']) }).strict();
const moveSchema = z.object({ teamId: z.string().min(1).max(40), groupId: z.string().min(1).max(40).nullable() }).strict();
const publishSchema = z
  .object({
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();
const matchSchema = z
  .object({ status: z.enum(['SCHEDULED', 'CHECKIN', 'LIVE', 'DONE']), scheduledAt: z.coerce.date(), map: z.string().trim().min(1).max(40) })
  .partial()
  .strict();
const reason = z.string().trim().min(3, 'Write the reason: the teams will see it').max(200);
const newTimeSchema = z.object({ at: z.coerce.date(), reason }).strict();
const cancelSchema = z.object({ reason }).strict();
const roomSchema = z
  .object({
    roomId: z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z-]{3,40}$/, 'Room ID: letters, numbers and dashes'),
    roomPassword: z.string().trim().min(1).max(40),
    release: z.boolean().default(false),
  })
  .strict();
const playerSchema = z
  .object({
    memberId: z.string().max(40).nullable().optional(),
    /** Registered player slot (1–6) of that team; used by the screenshot screen instead of memberId. */
    slot: z.number().int().min(1).max(6).optional(),
    subName: z.string().trim().max(40).nullable().optional(),
    kills: z.number().int().min(0).max(99),
    ocrText: z.string().max(80).nullable().optional(),
    ocrConfidence: z.number().min(0).max(1).nullable().optional(),
    verified: z.boolean().optional(),
  })
  .strict();
const resultsSchema = z
  .object({
    approve: z.boolean().default(false),
    source: z.enum(['manual', 'ocr']).default('manual'),
    /** "No screenshot available" (only for staff who may approve results). */
    noShots: z.boolean().default(false),
    results: z
      .array(
        z
          .object({
            teamId: z.string().min(1).max(40),
            place: z.number().int().min(1).max(60).nullable().optional(),
            kills: z.number().int().min(0).max(200).optional(),
            noShow: z.boolean().optional(),
            rounds: z.number().int().min(0).max(10).optional(),
            players: z.array(playerSchema).max(6).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(60),
  })
  .strict();
const decisionSchema = z.object({ decision: z.enum(['APPROVE', 'REJECT']) }).strict();

@Controller()
export class CompetitionController {
  constructor(private readonly c: CompetitionService) {}

  // Public
  @Public()
  @Get('tournaments/:slug/competition')
  view(@Param('slug') slug: string) {
    return this.c.publicView(slug);
  }

  @Public()
  @Get('tournaments/:slug/players')
  players(@Param('slug') slug: string) {
    return this.c.playerBoard(slug);
  }

  // Team
  @TeamOnly()
  @Get('team/me/matches')
  myMatches(@CurrentPrincipal() p: Principal) {
    return this.c.teamMatches(p);
  }

  @TeamOnly()
  @Post('team/me/matches/:id/checkin')
  checkIn(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.checkIn(p, id);
  }

  // Staff
  @Get('admin/tournaments/:id/competition')
  admin(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.adminView(p, id);
  }

  @RequirePermissions('tournament.manage')
  @Put('admin/tournaments/:id/format')
  format(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(formatSchema)) b: z.infer<typeof formatSchema>) {
    return this.c.setFormat(p, id, b);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/tournaments/:id/stages')
  generate(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(genSchema)) b: z.infer<typeof genSchema>) {
    return this.c.generateNext(p, id, b.mode);
  }

  @RequirePermissions('tournament.manage')
  @Delete('admin/stages/:id')
  remove(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.deleteDraft(p, id);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/stages/:id/move')
  move(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(moveSchema)) b: z.infer<typeof moveSchema>) {
    return this.c.moveTeam(p, id, b.teamId, b.groupId);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/stages/:id/place-wildcards')
  placeWc(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.placeWildCards(p, id);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/stages/:id/publish')
  publish(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(publishSchema)) b: z.infer<typeof publishSchema>) {
    return this.c.publish(p, id, b.startDate);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/stages/:id/qualify')
  qualify(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.qualify(p, id);
  }

  @RequirePermissions('match.room.manage')
  @Patch('admin/matches/:id')
  updateMatch(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(matchSchema)) b: z.infer<typeof matchSchema>) {
    return this.c.updateMatch(p, id, b);
  }

  @RequirePermissions('match.room.manage')
  @Post('admin/matches/:id/move')
  moveMatch(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(newTimeSchema)) b: z.infer<typeof newTimeSchema>) {
    return this.c.moveMatch(p, id, b.at, b.reason);
  }

  @RequirePermissions('result.approve')
  @Post('admin/matches/:id/cancel')
  cancelMatch(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(cancelSchema)) b: z.infer<typeof cancelSchema>) {
    return this.c.cancelMatch(p, id, b.reason);
  }

  @RequirePermissions('match.room.manage')
  @Put('admin/matches/:id/room')
  room(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(roomSchema)) b: z.infer<typeof roomSchema>) {
    return this.c.setRoom(p, id, b.roomId, b.roomPassword, b.release);
  }

  @RequirePermissions('match.room.manage')
  @Post('admin/matches/:id/checkin-all')
  checkInAll(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.checkInAll(p, id);
  }

  @RequirePermissions('result.submit')
  @Put('admin/matches/:id/results')
  results(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(resultsSchema)) b: z.infer<typeof resultsSchema>) {
    return this.c.saveResults(p, id, b.results, b.approve, b.source, b.noShots);
  }

  @RequirePermissions('match.room.manage')
  @Post('admin/stages/:id/remind')
  remindStage(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.remindStage(p, id);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/tournaments/:id/remind')
  remindTournament(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.c.remindTournament(p, id);
  }

  @RequirePermissions('result.approve')
  @Post('admin/matches/:id/decision')
  decide(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(decisionSchema)) b: z.infer<typeof decisionSchema>) {
    return this.c.decideResult(p, id, b.decision);
  }
}
