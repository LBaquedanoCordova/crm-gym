import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule } from './config/config.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuditModule } from './audit/audit.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { CommunicationModule } from './communication/communication.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RateLimitModule } from './trpc/rate-limit.module.js';
import { TrpcModule } from './trpc/trpc.module.js';
import { HealthModule } from './health/health.module.js';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    AuditModule,
    JobsModule,
    CommunicationModule,
    ReportsModule,
    RateLimitModule,
    // Rate limiting base (hardening completo en Fase 5). Aplica a rutas HTTP de Nest.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 120 }] }),
    TrpcModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
