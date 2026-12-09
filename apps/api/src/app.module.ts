import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PatientsModule } from './patients/patients.module.js';
import { MedicinesModule } from './medicines/medicines.module.js';
import { HomeModule } from './home/home.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { InboxModule } from './inbox/inbox.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ResultsModule } from './results/results.module.js';
import { SchedulingModule } from './scheduling/scheduling.module.js';
import { StaffModule } from './staff/staff.module.js';

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 120 }],
      // The e2e suite logs in dozens of times from one address.
      skipIf: () => process.env['NODE_ENV'] === 'test',
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    InboxModule,
    PaymentsModule,
    PatientsModule,
    SchedulingModule,
    ResultsModule,
    MedicinesModule,
    StaffModule,
    HomeModule,
    IntegrationsModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
