import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import type { HomeDto } from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { InboxService } from '../inbox/inbox.service.js';
import { MedicinesService } from '../medicines/medicines.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toObservationDto } from '../results/results.service.js';
import { appointmentInclude, toAppointmentDto } from '../scheduling/mappers.js';

/**
 * Everything the home screen shows, in one request, so the app makes one call
 * instead of four when it opens.
 */
@Controller('patients/:patientId/home')
@UseGuards(AuthGuard)
export class HomeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
    private readonly medicines: MedicinesService,
    private readonly inbox: InboxService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async home(@CurrentUser() user: AuthUser, @Param('patientId', new ParseUUIDPipe()) patientId: string): Promise<HomeDto> {
    await this.patients.assertAccess(user.accountId, patientId);
    const now = new Date();
    const [next, doses, report, unread] = await Promise.all([
      this.prisma.appointment.findFirst({
        where: { patientId, status: 'BOOKED', slot: { startsAt: { gt: now } } },
        include: appointmentInclude,
        orderBy: { slot: { startsAt: 'asc' } },
      }),
      this.medicines.doses(user.accountId, patientId, now),
      this.prisma.diagnosticReport.findFirst({
        where: { patientId, releasedAt: { not: null, lte: now }, status: { not: 'ENTERED_IN_ERROR' }, category: 'LAB' },
        include: { observations: { orderBy: { name: 'asc' } } },
        orderBy: { issuedAt: 'desc' },
      }),
      this.inbox.unreadCount(user.accountId),
    ]);

    let latestLab: HomeDto['latestLab'] = null;
    const obs = report?.observations.find((o) => o.flag && o.flag !== 'NORMAL') ?? report?.observations[0];
    if (report && obs) {
      const past = await this.prisma.observation.findMany({
        where: { code: obs.code, report: { patientId, releasedAt: { not: null, lte: now }, status: { not: 'ENTERED_IN_ERROR' } } },
        include: { report: { select: { issuedAt: true } } },
        orderBy: { report: { issuedAt: 'desc' } },
        take: 6,
      });
      latestLab = {
        reportId: report.id,
        title: report.title,
        issuedAt: report.issuedAt.toISOString(),
        observation: toObservationDto(obs),
        trend: past.map((p) => Number(p.value)).filter(Number.isFinite).reverse(),
      };
      await this.audit.record({ actorId: user.accountId, action: 'read', entity: 'DiagnosticReport', entityId: report.id });
    }
    return { nextAppointment: next ? toAppointmentDto(next) : null, doses, latestLab, unreadNotifications: unread };
  }
}
