import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditService } from './audit/audit.service';
import { AuthModule } from './auth/auth.module';
import { PrismaErrorsFilter } from './common/prisma-errors.filter';
import { CompetitionController } from './competition/competition.controller';
import { CompetitionService } from './competition/competition.service';
import { DemoToolsController } from './competition/demo-tools.controller';
import { DemoToolsService } from './competition/demo-tools.service';
import { HealthController } from './health.controller';
import { OpsController } from './ops/ops.controller';
import { OpsService } from './ops/ops.service';
import { OutboxService } from './notifications/outbox.service';
import { EmailSenderService } from './notifications/email-sender.service';
import { WhatsappSenderService } from './notifications/whatsapp-sender.service';
import { OcrController } from './ocr/ocr.controller';
import { OcrService } from './ocr/ocr.service';
import { StaffController } from './staff/staff.controller';
import { StaffService } from './staff/staff.service';
import { SiteController } from './site/site.controller';
import { SiteService } from './site/site.service';
import { PrismaModule } from './prisma/prisma.module';
import { RegistrationsController } from './registrations/registrations.controller';
import { RegistrationsService } from './registrations/registrations.service';
import { TeamToolsService } from './registrations/team-tools.service';
import { TournamentsController } from './tournaments/tournaments.controller';
import { TournamentsService } from './tournaments/tournaments.service';
import { WildcardsController } from './wildcards/wildcards.controller';
import { WildcardsService } from './wildcards/wildcards.service';

@Global()
@Module({
  providers: [AuditService, OutboxService, EmailSenderService, WhatsappSenderService],
  exports: [AuditService, OutboxService, EmailSenderService, WhatsappSenderService],
})
class CoreModule {}

@Module({
  imports: [
    PrismaModule,
    CoreModule,
    // In-memory rate limits for now; switches to Redis storage with the worker phase (needed for >1 API instance).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    AuthModule,
  ],
  controllers: [
    HealthController,
    TournamentsController,
    RegistrationsController,
    WildcardsController,
    OcrController,
    CompetitionController,
    OpsController,
    SiteController,
    StaffController,
    DemoToolsController,
  ],
  providers: [
    TournamentsService,
    RegistrationsService,
    TeamToolsService,
    WildcardsService,
    OcrService,
    CompetitionService,
    DemoToolsService,
    OpsService,
    SiteService,
    StaffService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: PrismaErrorsFilter },
  ],
})
export class AppModule {}
