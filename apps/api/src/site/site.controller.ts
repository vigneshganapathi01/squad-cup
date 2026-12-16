import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { CurrentPrincipal, Public, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ZodPipe } from '../common/zod.pipe';
import type { Upload } from '../ocr/ocr.service';
import { byteRange, MAX_VIDEO_BYTES, SiteService } from './site.service';

const https = z
  .string()
  .trim()
  .url()
  .max(255)
  .refine((u) => u.startsWith('https://'), 'Use an https:// link');
const id = z.string().uuid();
const adSchema = z
  .object({
    sponsor: z.string().trim().max(80).optional(),
    message: z.string().trim().max(300).optional(),
    mediaId: id.optional(),
    mediaUrl: https.optional(),
    mediaType: z.enum(['image', 'video']).optional(),
    linkUrl: https.optional(),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((a) => a.message || a.mediaId || a.mediaUrl, 'Choose an image or video, or write a message');
const sponsorSchema = z
  .object({ name: z.string().trim().min(1, 'Give the sponsor a name').max(40), logoId: id, linkUrl: https.optional(), isActive: z.boolean().default(true) })
  .strict();
const changeSchema = z.object({ isActive: z.boolean(), move: z.union([z.literal(-1), z.literal(1)]) }).partial().strict();
const bannerSchema = z.object({ userId: id.nullable(), mediaId: id.nullable() }).strict();
type Change = z.infer<typeof changeSchema>;

@Controller()
export class SiteController {
  constructor(private readonly site: SiteService) {}

  /** A public upload (ad, sponsor logo, tournament logo). The id never changes its content, so it can be cached for good. */
  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Get('media/:id')
  async media(@Param('id', new ZodPipe(id)) mediaId: string, @Req() req: Request, @Res() res: Response) {
    const f = await this.site.publicFile(mediaId);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Accept-Ranges', 'bytes');
    const r = byteRange(req.headers.range, f.data.length);
    if (r === 'bad') {
      res.status(416).setHeader('Content-Range', `bytes */${f.data.length}`);
      return res.end();
    }
    if (!r) return res.end(f.data);
    res.status(206).setHeader('Content-Range', `bytes ${r[0]}-${r[1]}/${f.data.length}`);
    return res.end(f.data.subarray(r[0], r[1] + 1));
  }

  @RequirePermissions('tournament.manage')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('admin/tournaments/:id/media')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_VIDEO_BYTES + 1, files: 1, fields: 0, parts: 1 } }))
  upload(@CurrentPrincipal() p: Principal, @Param('id') tid: string, @UploadedFile() file?: Upload) {
    return this.site.upload(p, tid, file);
  }

  @RequirePermissions('tournament.manage')
  @Put('admin/tournaments/:id/logo')
  logo(@CurrentPrincipal() p: Principal, @Param('id') tid: string, @Body(new ZodPipe(z.object({ mediaId: id.nullable() }).strict())) b: { mediaId: string | null }) {
    return this.site.setLogo(p, tid, b.mediaId);
  }

  @RequirePermissions('staff.manage')
  @Get('admin/tournaments/:id/banners')
  banners(@CurrentPrincipal() p: Principal, @Param('id') tid: string) {
    return this.site.banners(p, tid);
  }

  @RequirePermissions('staff.manage')
  @Put('admin/tournaments/:id/banners')
  setBanner(@CurrentPrincipal() p: Principal, @Param('id') tid: string, @Body(new ZodPipe(bannerSchema)) b: z.infer<typeof bannerSchema>) {
    return this.site.setBanner(p, tid, b.userId, b.mediaId);
  }

  @RequirePermissions('announcement.publish')
  @Get('admin/tournaments/:id/ads')
  ads(@CurrentPrincipal() p: Principal, @Param('id') tid: string) {
    return this.site.ads(p, tid);
  }

  @RequirePermissions('announcement.publish')
  @Post('admin/tournaments/:id/ads')
  addAd(@CurrentPrincipal() p: Principal, @Param('id') tid: string, @Body(new ZodPipe(adSchema)) b: z.infer<typeof adSchema>) {
    return this.site.addAd(p, tid, b);
  }

  @RequirePermissions('announcement.publish')
  @Patch('admin/ads/:id')
  changeAd(@CurrentPrincipal() p: Principal, @Param('id') adId: string, @Body(new ZodPipe(changeSchema)) b: Change) {
    return this.site.changeAd(p, adId, b);
  }

  @RequirePermissions('announcement.publish')
  @Delete('admin/ads/:id')
  @HttpCode(200)
  deleteAd(@CurrentPrincipal() p: Principal, @Param('id') adId: string) {
    return this.site.changeAd(p, adId, 'delete');
  }

  @RequirePermissions('announcement.publish')
  @Get('admin/tournaments/:id/sponsors')
  sponsors(@CurrentPrincipal() p: Principal, @Param('id') tid: string) {
    return this.site.sponsors(p, tid);
  }

  @RequirePermissions('announcement.publish')
  @Post('admin/tournaments/:id/sponsors')
  addSponsor(@CurrentPrincipal() p: Principal, @Param('id') tid: string, @Body(new ZodPipe(sponsorSchema)) b: z.infer<typeof sponsorSchema>) {
    return this.site.addSponsor(p, tid, b);
  }

  @RequirePermissions('announcement.publish')
  @Patch('admin/sponsors/:id')
  changeSponsor(@CurrentPrincipal() p: Principal, @Param('id') sid: string, @Body(new ZodPipe(changeSchema)) b: Change) {
    return this.site.changeSponsor(p, sid, b);
  }

  @RequirePermissions('announcement.publish')
  @Delete('admin/sponsors/:id')
  @HttpCode(200)
  deleteSponsor(@CurrentPrincipal() p: Principal, @Param('id') sid: string) {
    return this.site.changeSponsor(p, sid, 'delete');
  }

  @Public()
  @Get('tournaments/:slug/ads')
  publicAds(@Param('slug') slug: string) {
    return this.site.publicAds(slug);
  }
}
