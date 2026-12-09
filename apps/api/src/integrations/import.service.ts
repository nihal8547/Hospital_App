import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { NormBatch, NormPatient } from './normalized.js';

/** Who or what started an import. */
export interface ImportContext {
  staffId?: string;
  trigger: 'manual' | 'pull' | 'sync' | 'webhook';
  connectionId?: string;
}

export interface ImportResult {
  id: string;
  patients: number;
  reports: number;
  medicines: number;
  skipped: number;
  errors: string[];
}

const MAX_ERRORS = 50;

/**
 * Writes a normalised EMR batch into our database.
 * - Patients are matched by QID, then MRN. Missing MRN/phone are filled in; names are never overwritten.
 * - Reports and medicines are idempotent on their source id, so the same feed can be sent twice.
 * - Imported reports stay unreleased: a doctor must review and release them before the patient sees them.
 */
@Injectable()
export class ImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async upsertPatient(p: NormPatient): Promise<{ id: string; created: boolean } | string> {
    const existing =
      (p.qid ? await this.prisma.patient.findUnique({ where: { qid: p.qid } }) : null) ??
      (p.mrn ? await this.prisma.patient.findUnique({ where: { mrn: p.mrn } }) : null);
    if (existing) {
      // Never let a feed move an MRN to a different person.
      if (p.mrn && existing.mrn && existing.mrn !== p.mrn) return `Patient ${p.mrn}: QID matches a record with another MRN, skipped`;
      const fill: { mrn?: string; phone?: string; fullNameAr?: string } = {};
      if (p.mrn && !existing.mrn) fill.mrn = p.mrn;
      if (p.phone && !existing.phone) fill.phone = p.phone;
      if (p.fullNameAr && !existing.fullNameAr) fill.fullNameAr = p.fullNameAr;
      if (Object.keys(fill).length) await this.prisma.patient.update({ where: { id: existing.id }, data: fill });
      return { id: existing.id, created: false };
    }
    if (!p.dateOfBirth || !p.gender) return `Patient ${p.mrn ?? p.key}: needs date of birth and gender to create, skipped`;
    if (!p.qid && !p.mrn) return `Patient ${p.key}: no QID or MRN, skipped`;
    const created = await this.prisma.patient.create({
      data: {
        qid: p.qid,
        mrn: p.mrn,
        fullNameEn: p.fullNameEn,
        fullNameAr: p.fullNameAr,
        dateOfBirth: new Date(`${p.dateOfBirth}T00:00:00Z`),
        gender: p.gender,
        phone: p.phone,
      },
    });
    return { id: created.id, created: true };
  }

  async run(batch: NormBatch, source: string, format: 'FHIR' | 'HL7', ctx: ImportContext): Promise<ImportResult> {
    const errors = [...batch.errors];
    let patients = 0;
    let reports = 0;
    let medicines = 0;
    let skipped = 0;
    const ids = new Map<string, string>();

    for (const p of batch.patients) {
      const r = await this.upsertPatient(p);
      if (typeof r === 'string') {
        errors.push(r);
        skipped += 1;
      } else {
        ids.set(p.key, r.id);
        if (r.created) patients += 1;
      }
    }

    for (const r of batch.reports) {
      const patientId = ids.get(r.patientKey);
      if (!patientId) {
        errors.push(`Report ${r.sourceId}: patient not found in this import`);
        skipped += 1;
        continue;
      }
      const existing = await this.prisma.diagnosticReport.findUnique({ where: { sourceMsgId: r.sourceId } });
      if (existing) {
        // A corrected or cancelled result replaces values only while it is still unreleased.
        if (existing.releasedAt || r.status === existing.status) {
          skipped += 1;
          continue;
        }
        await this.prisma.$transaction([
          this.prisma.observation.deleteMany({ where: { reportId: existing.id } }),
          this.prisma.diagnosticReport.update({
            where: { id: existing.id },
            data: { status: r.status, title: r.title, issuedAt: r.issuedAt, orderedBy: r.orderedBy, observations: { create: r.observations } },
          }),
        ]);
        reports += 1;
        continue;
      }
      await this.prisma.diagnosticReport.create({
        data: {
          patientId,
          sourceMsgId: r.sourceId,
          title: r.title,
          category: r.category,
          status: r.status,
          issuedAt: r.issuedAt,
          orderedBy: r.orderedBy,
          observations: { create: r.observations },
        },
      });
      reports += 1;
    }

    for (const m of batch.medicines) {
      const patientId = ids.get(m.patientKey);
      if (!patientId) {
        errors.push(`Medicine ${m.sourceId}: patient not found in this import`);
        skipped += 1;
        continue;
      }
      const { patientKey: _key, ...data } = m;
      const done = await this.prisma.prescription.upsert({
        where: { sourceId: m.sourceId },
        create: { ...data, patientId },
        update: { dose: data.dose, frequency: data.frequency, doseTimes: data.doseTimes, endsAt: data.endsAt, refillsLeft: data.refillsLeft, instructions: data.instructions },
      });
      if (done) medicines += 1;
    }

    const log = await this.prisma.emrImport.create({
      data: { source, format, staffId: ctx.staffId, trigger: ctx.trigger, connectionId: ctx.connectionId, patients, reports, medicines, skipped, errors: errors.slice(0, MAX_ERRORS) },
    });
    await this.audit.record({ actorId: ctx.staffId ?? null, action: `import.${ctx.trigger}`, entity: 'EmrImport', entityId: log.id });
    return { id: log.id, patients, reports, medicines, skipped, errors: log.errors };
  }
}
