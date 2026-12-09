import { Injectable, NotFoundException } from '@nestjs/common';
import type { ObservationDto, ReportDetailDto, ReportSummaryDto, TrendPoint } from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PatientsService } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Patients only ever see reports a clinician (or a release rule) has released. */
const visibleToPatient = (now: Date) => ({
  releasedAt: { not: null, lte: now },
  status: { not: 'ENTERED_IN_ERROR' as const },
});

type ObservationRow = Prisma.ObservationGetPayload<object>;
type ReportRow = Prisma.DiagnosticReportGetPayload<{ include: { observations: true } }>;

export function toObservationDto(o: ObservationRow): ObservationDto {
  return {
    id: o.id,
    code: o.code,
    name: o.name,
    value: o.value,
    unit: o.unit,
    referenceLow: o.referenceLow,
    referenceHigh: o.referenceHigh,
    flag: o.flag,
  };
}

const isAbnormal = (o: ObservationRow) => o.flag !== null && o.flag !== 'NORMAL';

function toSummary(r: ReportRow): ReportSummaryDto {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    issuedAt: r.issuedAt.toISOString(),
    releasedAt: r.releasedAt!.toISOString(),
    orderedBy: r.orderedBy,
    hasPdf: r.pdfObject !== null,
    abnormalCount: r.observations.filter(isAbnormal).length,
    observations: r.observations.map(toObservationDto),
  };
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
      include: { observations: { orderBy: { name: 'asc' } } },
      orderBy: { issuedAt: 'desc' },
      take: 200,
    });
    await this.audit.record({ actorId: accountId, action: 'list', entity: 'DiagnosticReport', entityId: patientId });
    return rows.map(toSummary);
  }

  async detail(accountId: string, patientId: string, reportId: string, now = new Date()): Promise<ReportDetailDto> {
    await this.patients.assertAccess(accountId, patientId);
    const r = await this.prisma.diagnosticReport.findFirst({
      where: { id: reportId, patientId, ...visibleToPatient(now) },
      include: { observations: { orderBy: { name: 'asc' } } },
    });
    if (!r) throw new NotFoundException('Report not found');
    await this.audit.record({ actorId: accountId, action: 'read', entity: 'DiagnosticReport', entityId: r.id });
    return { ...toSummary(r), doctorNote: r.doctorNote, releasedBy: r.releasedBy };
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
      referenceLow: o.referenceLow,
      referenceHigh: o.referenceHigh,
      doctorNote: o.report.doctorNote,
      releasedBy: o.report.releasedBy,
    }));
  }
}
