import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Public } from './auth/decorators';
import { PrismaService } from './prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: the process is up. */
  @Public()
  @Get()
  live() {
    return { ok: true };
  }

  /** Readiness: the database answers. Used by the uptime check and Docker. */
  @Public()
  @Get('ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true, db: 'up' };
    } catch (err) {
      // Server log only (never sent to the browser): the driver's message, e.g. a TLS or login problem. It has no password.
      const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
      new Logger('Health').error(`Database not ready: ${e.cause?.code ?? e.code ?? ''} ${(e.cause?.message ?? e.message ?? '').slice(0, 300)}`);
      throw new ServiceUnavailableException({ ok: false, db: 'down' });
    }
  }
}
