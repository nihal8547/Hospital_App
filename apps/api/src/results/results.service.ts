import { Injectable, NotFoundException } from '@nestjs/common';
import type { ObservationDto, ReportDetailDto, ReportSummaryDto } from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Patients only ever see reports a clinician (or a release rule) has released. */
const visibleToPatient = (now: Date) => ({
  releasedAt: { not: null, lte: now },
  status: { not: 'ENTERED_IN_ERROR' as const },
});

export interface TrendPoint {
  reportId: string;
  issuedAt: string;
  value: string;
  unit: string | null;
  flag: ObservationDto['flag'];
}

@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
    private readonly audit: AuditService,
  ) {}

  async list(accountId: string, patientId: string, now = new Date()): Promise<ReportSummaryDto[]> {
    await this.patients.assertAccess(accountId, patientId);
    const rows = await this.prisma.diagnosticReport.findMany({
      where: { patientId, ...visibleToPatient(now) },
      orderBy: { issuedAt: 'desc' },
      take: 200,
    });
    await this.audit.record({ actorId: accountId, action: 'list', entity: 'DiagnosticReport', entityId: patientId });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      issuedAt: r.issuedAt.toISOString(),
      releasedAt: r.releasedAt!.toISOString(),
      hasPdf: r.pdfObject !== null,
    }));
  }

  async detail(accountId: string, patientId: string, reportId: string, now = new Date()): Promise<ReportDetailDto> {
    await this.patients.assertAccess(accountId, patientId);
    const r = await this.prisma.diagnosticReport.findFirst({
      where: { id: reportId, patientId, ...visibleToPatient(now) },
      include: { observations: { orderBy: { name: 'asc' } } },
    });
    if (!r) throw new NotFoundException('Report not found');
    await this.audit.record({ actorId: accountId, action: 'read', entity: 'DiagnosticReport', entityId: r.id });
    return {
      id: r.id,
      title: r.title,
      category: r.category,
      issuedAt: r.issuedAt.toISOString(),
      releasedAt: r.releasedAt!.toISOString(),
      hasPdf: r.pdfObject !== null,
      observations: r.observations.map((o) => ({
        id: o.id,
        code: o.code,
        name: o.name,
        value: o.value,
        unit: o.unit,
        referenceLow: o.referenceLow,
        referenceHigh: o.referenceHigh,
        flag: o.flag,
      })),
    };
  }

  /** Past values of one test, oldest first, for the trend chart. */
  async trend(accountId: string, patientId: string, code: string, now = new Date()): Promise<TrendPoint[]> {
    await this.patients.assertAccess(accountId, patientId);
    const rows = await this.prisma.observation.findMany({
      where: { code, report: { patientId, ...visibleToPatient(now) } },
      include: { report: true },
      orderBy: { report: { issuedAt: 'asc' } },
      take: 100,
    });
    await this.audit.record({ actorId: accountId, action: 'trend', entity: 'Observation', entityId: `${patientId}:${code}` });
    return rows.map((o) => ({
      reportId: o.reportId,
      issuedAt: o.report.issuedAt.toISOString(),
      value: o.value,
      unit: o.unit,
      flag: o.flag,
    }));
  }
}
