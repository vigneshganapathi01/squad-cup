import { Controller, Get, HttpCode, Param, Post, Req, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { MAX_SHOT_BYTES, OcrService, type Upload } from './ocr.service';

@Controller()
export class OcrController {
  constructor(private readonly ocr: OcrService) {}

  @RequirePermissions('ocr.run')
  @Get('admin/ocr/status')
  status() {
    return this.ocr.status();
  }

  /** Multipart: shot1 (required) and shot2 (optional, the list scrolled to the bottom). Kept in memory, never stored. */
  @RequirePermissions('ocr.run')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('admin/tournaments/:tournamentId/ocr/extract')
  @HttpCode(200)
  @UseInterceptors(
    FileFieldsInterceptor([{ name: 'shot1', maxCount: 1 }, { name: 'shot2', maxCount: 1 }], {
      limits: { fileSize: MAX_SHOT_BYTES, files: 2, fields: 0, parts: 2 },
    }),
  )
  extract(
    @CurrentPrincipal() p: Principal,
    @Param('tournamentId') tournamentId: string,
    @UploadedFiles() files: { shot1?: Upload[]; shot2?: Upload[] } = {},
    @Req() req: Request,
  ) {
    const shots = [...(files.shot1 ?? []), ...(files.shot2 ?? [])];
    return this.ocr.extract(p, tournamentId, shots, req.ip);
  }
}
