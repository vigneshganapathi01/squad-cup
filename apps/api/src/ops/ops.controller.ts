import { Body, Controller, Delete, Get, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, RequirePermissions, TeamOnly } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import type { Upload } from '../ocr/ocr.service';
import { MAX_IMAGE_BYTES } from '../site/site.service';
import { OpsService } from './ops.service';

const complaintSchema = z.object({ reason: z.string().trim().min(5, 'Say what happened').max(1000), matchId: z.string().max(40).optional() }).strict();
const answerSchema = z.object({ answer: z.string().trim().min(1).max(1000), close: z.boolean().default(false) }).strict();
const waSchema = z.object({ key: z.string().max(120), mobile: z.string().regex(/^\d{10,15}$/) }).strict();
const waAllSchema = z.object({ items: z.array(waSchema).min(1).max(3000) }).strict();
const waRetrySchema = z.object({ keys: z.array(z.string().max(120)).min(1).max(3000) }).strict();

const nextSchema = z.object({ name: z.string().trim().min(3, 'Write the name of the next tournament').max(80), opensOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date registration opens') }).strict();

@Controller()
export class OpsController {
  constructor(private readonly ops: OpsService) {}

  @RequirePermissions('audit.view')
  @Get('admin/log')
  log(@CurrentPrincipal() p: Principal, @Query('limit') limit?: string) {
    return this.ops.log(p, Number(limit) || 200);
  }

  @RequirePermissions('registration.view')
  @Get('admin/tournaments/:id/overview')
  overview(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.ops.overview(p, id);
  }

  @RequirePermissions('registration.view')
  @Get('admin/tournaments/:id/whatsapp-templates')
  waTemplates(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Query('team') team?: string) {
    return this.ops.waTemplates(p, id, typeof team === 'string' ? team : undefined);
  }

  @RequirePermissions('registration.view')
  @Get('admin/tournaments/:id/messages')
  messages(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.ops.messages(p, id);
  }

  @RequirePermissions('registration.view')
  @Post('admin/tournaments/:id/whatsapp-sent')
  waSent(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(waSchema)) b: z.infer<typeof waSchema>) {
    return this.ops.markWhatsapp(p, id, [b]);
  }

  @RequirePermissions('registration.view')
  @Post('admin/tournaments/:id/whatsapp-sent-all')
  waSentAll(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(waAllSchema)) b: z.infer<typeof waAllSchema>) {
    return this.ops.markWhatsapp(p, id, b.items);
  }

  @RequirePermissions('registration.view')
  @Post('admin/tournaments/:id/whatsapp-retry')
  waRetry(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(waRetrySchema)) b: z.infer<typeof waRetrySchema>) {
    return this.ops.retryWhatsapp(p, id, b.keys);
  }

  @TeamOnly()
  @Get('team/me/complaints')
  myComplaints(@CurrentPrincipal() p: Principal) {
    return this.ops.teamComplaints(p);
  }

  @TeamOnly()
  @Post('team/me/complaints')
  fileComplaint(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(complaintSchema)) b: z.infer<typeof complaintSchema>) {
    return this.ops.fileComplaint(p, b.reason, b.matchId);
  }

  @RequirePermissions('tournament.manage')
  @Post('admin/tournaments/:id/announce-next')
  announceNext(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(nextSchema)) b: z.infer<typeof nextSchema>) {
    return this.ops.announceNext(p, id, b.name, new Date(`${b.opensOn}T12:00:00+05:30`));
  }

  @RequirePermissions('result.submit')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('admin/matches/:id/screenshots')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES + 1, files: 1, fields: 0, parts: 1 } }))
  addShot(@CurrentPrincipal() p: Principal, @Param('id') id: string, @UploadedFile() file?: Upload) {
    return this.ops.addShot(p, id, file);
  }

  @RequirePermissions('result.submit')
  @Get('admin/matches/:id/screenshots/:shot')
  async shotFile(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Param('shot') shot: string, @Res() res: Response) {
    const f = await this.ops.shotFile(p, id, shot);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(f.data);
  }

  @RequirePermissions('result.submit')
  @Delete('admin/matches/:id/screenshots/:shot')
  dropShot(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Param('shot') shot: string) {
    return this.ops.dropShot(p, id, shot);
  }

  @TeamOnly()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('team/me/complaints/:id/screenshot')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES + 1, files: 1, fields: 0, parts: 1 } }))
  complaintShot(@CurrentPrincipal() p: Principal, @Param('id') id: string, @UploadedFile() file?: Upload) {
    return this.ops.complaintShot(p, id, file);
  }

  @RequirePermissions('complaint.answer')
  @Get('admin/complaints/:id/screenshot')
  async complaintShotFile(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Res() res: Response) {
    const f = await this.ops.complaintShotFile(p, id);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(f.data);
  }

  @RequirePermissions('complaint.answer')
  @Get('admin/tournaments/:id/complaints')
  complaints(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.ops.complaints(p, id);
  }

  @RequirePermissions('complaint.answer')
  @Post('admin/complaints/:id/answer')
  answer(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(answerSchema)) b: z.infer<typeof answerSchema>) {
    return this.ops.answerComplaint(p, id, b.answer, b.close);
  }
}
