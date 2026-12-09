import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AppointmentAction,
  CreateReportInput,
  GenerateSlotsInput,
  StaffAppointmentDto,
  StaffReportDto,
} from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import type { ObservationFlag, Prisma } from '../generated/prisma/client.js';
import { InboxService } from '../inbox/inbox.service.js';
import { WebhooksService } from '../integrations/webhooks.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { appointmentInclude, type AppointmentRow } from '../scheduling/mappers.js';
import { addDays, qatarDayRange, qatarInstant, qatarWeekday } from '../scheduling/qatar-time.js';
import type { StaffUserCtx } from './staff.guard.js';

type StaffReportRow = Prisma.DiagnosticReportGetPayload<{ include: { patient: true; observations: true } }>;

function toStaffAppointment(a: AppointmentRow): StaffAppointmentDto {
  return {
    id: a.id,
    status: a.status,
    visitType: a.visitType,
    startsAt: a.slot.startsAt.toISOString(),
    patient: { id: a.patient.id, fullNameEn: a.patient.fullNameEn, mrn: a.patient.mrn, qid: a.patient.qid ? `*******${a.patient.qid.slice(-4)}` : null },
    practitioner: { id: a.slot.practitioner.id, nameEn: a.slot.practitioner.nameEn },
    branch: { nameEn: a.slot.branch.nameEn },
    reason: a.reason,
    bookingRef: a.bookingRef,
    paymentStatus: a.paymentStatus,
    paymentMethod: a.paymentMethod,
    amountQar: a.amountQar,
    checkedInAt: a.checkedInAt?.toISOString() ?? null,
  };
}

function toStaffReport(r: StaffReportRow): StaffReportDto {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    issuedAt: r.issuedAt.toISOString(),
    releasedAt: r.releasedAt?.toISOString() ?? null,
    orderedBy: r.orderedBy,
    patient: { id: r.patient.id, fullNameEn: r.patient.fullNameEn, mrn: r.patient.mrn },
    observations: r.observations.map((o) => ({
      name: o.name,
      value: o.value,
      unit: o.unit,
      flag: o.flag,
      referenceLow: o.referenceLow,
      referenceHigh: o.referenceHigh,
    })),
  };
}

/** Flag a numeric value against its reference range. Non-numeric values get no flag. */
export function flagFor(value: string, low?: number, high?: number): ObservationFlag | null {
  const n = Number(value);
  if (!Number.isFinite(n) || (low === undefined && high === undefined)) return null;
  if (low !== undefined && n < low) return 'LOW';
  if (high !== undefined && n > high) return 'HIGH';
  return 'NORMAL';
}

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inbox: InboxService,
    private readonly webhooks: WebhooksService,
  ) {}

  async appointments(staff: StaffUserCtx, date: string, practitionerId?: string): Promise<StaffAppointmentDto[]> {
    const { from, to } = qatarDayRange(date);
    // Doctors see their own list unless they pick another doctor.
    const doctorFilter = practitionerId ?? (staff.role === 'DOCTOR' ? staff.practitionerId ?? undefined : undefined);
    const rows = await this.prisma.appointment.findMany({
      where: {
        status: { in: ['BOOKED', 'COMPLETED', 'NO_SHOW'] },
        slot: { startsAt: { gte: from, lt: to }, ...(doctorFilter ? { practitionerId: doctorFilter } : {}) },
      },
      include: appointmentInclude,
      orderBy: { slot: { startsAt: 'asc' } },
    });
    await this.audit.record({ actorId: staff.id, action: 'list', entity: 'Appointment', entityId: date });
    return rows.map(toStaffAppointment);
  }

  async appointmentAction(staff: StaffUserCtx, id: string, action: AppointmentAction): Promise<StaffAppointmentDto> {
    const appt = await this.prisma.appointment.findUnique({ where: { id }, include: appointmentInclude });
    if (!appt) throw new NotFoundException('Appointment not found');
    if (appt.status !== 'BOOKED') throw new ConflictException(`This appointment is ${appt.status.toLowerCase()}.`);
    const now = new Date();
    const data: Prisma.AppointmentUpdateInput =
      action === 'check-in'
        ? { checkedInAt: now }
        : action === 'complete'
          ? { status: 'COMPLETED', checkedInAt: appt.checkedInAt ?? now }
          : { status: 'NO_SHOW' };
    const row = await this.prisma.appointment.update({ where: { id }, data, include: appointmentInclude });
    await this.audit.record({ actorId: staff.id, action, entity: 'Appointment', entityId: id });
    return toStaffAppointment(row);
  }

  async reports(staff: StaffUserCtx, status: 'pending' | 'released'): Promise<StaffReportDto[]> {
    const rows = await this.prisma.diagnosticReport.findMany({
      where: status === 'pending' ? { releasedAt: null, status: { not: 'ENTERED_IN_ERROR' } } : { releasedAt: { not: null } },
      include: { patient: true, observations: { orderBy: { name: 'asc' } } },
      orderBy: { issuedAt: status === 'pending' ? 'asc' : 'desc' },
      take: 100,
    });
    await this.audit.record({ actorId: staff.id, action: 'list', entity: 'DiagnosticReport', entityId: status });
    return rows.map(toStaffReport);
  }

  async releaseReport(staff: StaffUserCtx, id: string, doctorNote?: string): Promise<StaffReportDto> {
    const now = new Date();
    const updated = await this.prisma.diagnosticReport.updateMany({
      where: { id, releasedAt: null },
      data: { releasedAt: now, releasedBy: staff.name, doctorNote: doctorNote ?? null },
    });
    if (updated.count !== 1) throw new ConflictException('This report was already released or does not exist.');
    const r = await this.prisma.diagnosticReport.findUniqueOrThrow({
      where: { id },
      include: { patient: true, observations: { orderBy: { name: 'asc' } } },
    });
    await this.audit.record({ actorId: staff.id, action: 'release', entity: 'DiagnosticReport', entityId: id });
    await this.inbox.notifyPatient(r.patientId, {
      kind: 'RESULT',
      title: 'New lab result ready',
      body: `${r.title} from ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'short' }).format(r.issuedAt)} is ready to view.`,
      link: `/labs/${r.id}`,
      patientId: r.patientId,
    });
    await this.webhooks.emit('report.released', { patientId: r.patientId, reportId: r.id });
    return toStaffReport(r);
  }

  /** Manual result entry. Stands in for the lab system (LIS) feed until that integration exists. */
  async createReport(staff: StaffUserCtx, input: CreateReportInput): Promise<StaffReportDto> {
    const patient = await this.prisma.patient.findUnique({ where: { id: input.patientId } });
    if (!patient) throw new NotFoundException('Patient not found');
    const r = await this.prisma.diagnosticReport.create({
      data: {
        patientId: input.patientId,
        title: input.title,
        category: input.category,
        orderedBy: input.orderedBy ?? null,
        issuedAt: input.issuedAt ? new Date(input.issuedAt) : new Date(),
        observations: {
          create: input.observations.map((o) => ({
            code: o.code,
            name: o.name,
            value: o.value,
            unit: o.unit ?? null,
            referenceLow: o.referenceLow ?? null,
            referenceHigh: o.referenceHigh ?? null,
            flag: flagFor(o.value, o.referenceLow, o.referenceHigh),
          })),
        },
      },
      include: { patient: true, observations: { orderBy: { name: 'asc' } } },
    });
    await this.audit.record({ actorId: staff.id, action: 'create', entity: 'DiagnosticReport', entityId: r.id });
    return toStaffReport(r);
  }

  async searchPatients(staff: StaffUserCtx, q: string) {
    const term = q.trim();
    if (term.length < 2) return [];
    const rows = await this.prisma.patient.findMany({
      where: {
        OR: [
          { fullNameEn: { contains: term, mode: 'insensitive' } },
          { fullNameAr: { contains: term } },
          { qid: term },
          { mrn: term },
          { links: { some: { account: { phone: { contains: term.replace(/\s/g, '') } } } } },
        ],
      },
      orderBy: { fullNameEn: 'asc' },
      take: 25,
    });
    await this.audit.record({ actorId: staff.id, action: 'search', entity: 'Patient', entityId: null });
    return rows.map((p) => ({
      id: p.id,
      fullNameEn: p.fullNameEn,
      fullNameAr: p.fullNameAr,
      dateOfBirth: p.dateOfBirth.toISOString().slice(0, 10),
      gender: p.gender,
      mrn: p.mrn,
      // Only the last 4 digits leave the API; staff match on the full QID through search.
      qid: p.qid ? `*******${p.qid.slice(-4)}` : null,
    }));
  }

  async practitioners() {
    const rows = await this.prisma.practitioner.findMany({ include: { branch: true }, orderBy: { nameEn: 'asc' } });
    return rows.map((p) => ({
      id: p.id,
      nameEn: p.nameEn,
      specialty: p.specialty,
      branch: p.branch.nameEn,
      feeQar: p.feeQar,
      slotMinutes: p.slotMinutes,
      active: p.active,
    }));
  }

  async generateSlots(staff: StaffUserCtx, practitionerId: string, input: GenerateSlotsInput): Promise<{ created: number }> {
    const doc = await this.prisma.practitioner.findUnique({ where: { id: practitionerId } });
    if (!doc) throw new NotFoundException('Doctor not found');
    if (input.to < input.from) throw new BadRequestException('"to" must be on or after "from".');
    if (input.endTime <= input.startTime) throw new BadRequestException('End time must be after start time.');
    const data: Prisma.SlotCreateManyInput[] = [];
    for (let day = input.from, n = 0; day <= input.to && n < 92; day = addDays(day, 1), n++) {
      if (!input.weekdays.includes(qatarWeekday(day))) continue;
      const end = qatarInstant(day, input.endTime).getTime();
      for (let t = qatarInstant(day, input.startTime).getTime(); t + doc.slotMinutes * 60_000 <= end; t += doc.slotMinutes * 60_000) {
        data.push({ practitionerId, branchId: doc.branchId, startsAt: new Date(t), endsAt: new Date(t + doc.slotMinutes * 60_000) });
      }
    }
    const res = await this.prisma.slot.createMany({ data, skipDuplicates: true });
    await this.audit.record({ actorId: staff.id, action: 'generate-slots', entity: 'Slot', entityId: practitionerId });
    return { created: res.count };
  }

  async refills(staff: StaffUserCtx) {
    const rows = await this.prisma.refillRequest.findMany({
      where: { status: 'REQUESTED' },
      include: { prescription: { include: { patient: true } } },
      orderBy: { createdAt: 'asc' },
    });
    await this.audit.record({ actorId: staff.id, action: 'list', entity: 'RefillRequest', entityId: null });
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      drugName: r.prescription.drugName,
      dose: r.prescription.dose,
      prescribedBy: r.prescription.prescribedBy,
      patient: { id: r.prescription.patient.id, fullNameEn: r.prescription.patient.fullNameEn },
    }));
  }

  async decideRefill(staff: StaffUserCtx, id: string, approve: boolean): Promise<void> {
    const now = new Date();
    const r = await this.prisma.refillRequest.findUnique({ where: { id }, include: { prescription: true } });
    if (!r || r.status !== 'REQUESTED') throw new ConflictException('This request was already handled.');
    await this.prisma.$transaction([
      this.prisma.refillRequest.update({
        where: { id },
        data: { status: approve ? 'APPROVED' : 'REJECTED', decidedBy: staff.name, decidedAt: now },
      }),
      ...(approve && r.prescription.durationDays
        ? [
            this.prisma.prescription.update({
              where: { id: r.prescriptionId },
              data: {
                endsAt: new Date(Math.max(now.getTime(), r.prescription.endsAt?.getTime() ?? 0) + r.prescription.durationDays * 86_400_000),
              },
            }),
          ]
        : []),
    ]);
    await this.audit.record({ actorId: staff.id, action: approve ? 'approve' : 'reject', entity: 'RefillRequest', entityId: id });
    await this.inbox.notifyPatient(r.prescription.patientId, {
      kind: 'MEDICINE',
      title: approve ? 'Refill approved' : 'Refill not approved',
      body: approve
        ? `${r.prescription.drugName} is ready to collect at the pharmacy.`
        : `Your doctor did not approve the refill of ${r.prescription.drugName}. Please book a visit.`,
      link: '/medicines',
      patientId: r.prescription.patientId,
    });
  }
}
