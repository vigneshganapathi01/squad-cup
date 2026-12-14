import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentPrincipal, Public, RequirePermissions, TeamOnly } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { OpsService } from './ops.service';

const https = z
  .string()
  .trim()
  .url()
  .max(255)
  .refine((u) => u.startsWith('https://'), 'Use an https:// link');
const adSchema = z
  .object({
    sponsor: z.string().trim().max(80).optional(),
    message: z.string().trim().max(300).optional(),
    mediaUrl: https.optional(),
    mediaType: z.enum(['image', 'video']).optional(),
    linkUrl: https.optional(),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((a) => a.message || a.mediaUrl, 'Add a message or an image/video link');
const complaintSchema = z.object({ reason: z.string().trim().min(5, 'Say what happened').max(1000), matchId: z.string().max(40).optional() }).strict();
const answerSchema = z.object({ answer: z.string().trim().min(1).max(1000), close: z.boolean().default(false) }).strict();
const waSchema = z.object({ key: z.string().max(120), mobile: z.string().regex(/^\d{10,15}$/) }).strict();
const waAllSchema = z.object({ items: z.array(waSchema).min(1).max(3000) }).strict();
const waRetrySchema = z.object({ keys: z.array(z.string().max(120)).min(1).max(3000) }).strict();

@Controller()
export class OpsController {
  constructor(private readonly ops: OpsService) {}

  @RequirePermissions('audit.view')
  @Get('admin/log')
  log(@CurrentPrincipal() p: Principal, @Query('limit') limit?: string) {
    return this.ops.log(p, Number(limit) || 200);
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

  @RequirePermissions('announcement.publish')
  @Get('admin/tournaments/:id/ads')
  ads(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.ops.ads(p, id);
  }

  @RequirePermissions('announcement.publish')
  @Post('admin/tournaments/:id/ads')
  addAd(@CurrentPrincipal() p: Principal, @Param('id') id: string, @Body(new ZodPipe(adSchema)) b: z.infer<typeof adSchema>) {
    return this.ops.saveAd(p, id, b);
  }

  @RequirePermissions('announcement.publish')
  @Patch('admin/ads/:id')
  toggleAd(
    @CurrentPrincipal() p: Principal,
    @Param('id') id: string,
    @Body(new ZodPipe(z.object({ isActive: z.boolean() }).strict()))
    b: { isActive: boolean },
  ) {
    return this.ops.setAd(p, id, b.isActive);
  }

  @RequirePermissions('announcement.publish')
  @Delete('admin/ads/:id')
  deleteAd(@CurrentPrincipal() p: Principal, @Param('id') id: string) {
    return this.ops.setAd(p, id, null);
  }

  @Public()
  @Get('tournaments/:slug/ads')
  publicAds(@Param('slug') slug: string) {
    return this.ops.publicAds(slug);
  }
}
