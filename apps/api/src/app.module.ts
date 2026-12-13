import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditService } from './audit/audit.service';
import { AuthModule } from './auth/auth.module';
import { PrismaErrorsFilter } from './common/prisma-errors.filter';
import { HealthController } from './health.controller';
import { OutboxService } from './notifications/outbox.service';
import { OcrController } from './ocr/ocr.controller';
import { OcrService } from './ocr/ocr.service';
import { PrismaModule } from './prisma/prisma.module';
import { RegistrationsController } from './registrations/registrations.controller';
import { RegistrationsService } from './registrations/registrations.service';
import { TournamentsController } from './tournaments/tournaments.controller';
import { TournamentsService } from './tournaments/tournaments.service';
import { WildcardsController } from './wildcards/wildcards.controller';
import { WildcardsService } from './wildcards/wildcards.service';

@Global()
@Module({ providers: [AuditService, OutboxService], exports: [AuditService, OutboxService] })
class CoreModule {}

@Module({
  imports: [
    PrismaModule,
    CoreModule,
    // In-memory rate limits for now; switches to Redis storage with the worker phase (needed for >1 API instance).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    AuthModule,
  ],
  controllers: [HealthController, TournamentsController, RegistrationsController, WildcardsController, OcrController],
  providers: [
    TournamentsService,
    RegistrationsService,
    WildcardsService,
    OcrService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: PrismaErrorsFilter },
  ],
})
export class AppModule {}
