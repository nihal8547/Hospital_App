import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { DoseDto, MarkDoseInput, PrescriptionDto } from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { qatarDate, qatarDayRange, qatarInstant } from '../scheduling/qatar-time.js';

const DAY_MS = 86_400_000;

@Injectable()
export class MedicinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
    private readonly audit: AuditService,
  ) {}

  async prescriptions(accountId: string, patientId: string, now = new Date()): Promise<PrescriptionDto[]> {
    await this.patients.assertAccess(accountId, patientId);
    const rows = await this.prisma.prescription.findMany({
      where: { patientId },
      include: { refills: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { prescribedAt: 'desc' },
      take: 200,
    });
    await this.audit.record({ actorId: accountId, action: 'list', entity: 'Prescription', entityId: patientId });
    return rows.map((p) => ({
      id: p.id,
      drugName: p.drugName,
      dose: p.dose,
      frequency: p.frequency,
      doseTimes: p.doseTimes,
      durationDays: p.durationDays,
      instructions: p.instructions,
      prescribedBy: p.prescribedBy,
      prescribedAt: p.prescribedAt.toISOString(),
      endsAt: p.endsAt?.toISOString() ?? null,
      daysLeft: p.endsAt ? Math.max(0, Math.ceil((p.endsAt.getTime() - now.getTime()) / DAY_MS)) : null,
      active: p.endsAt === null || p.endsAt > now,
      refillsLeft: p.refillsLeft,
      refillStatus: p.refills[0]?.status ?? null,
    }));
  }

  /** Today's scheduled doses (Qatar day) from active prescriptions, with taken status. */
  async doses(accountId: string, patientId: string, now = new Date()): Promise<DoseDto[]> {
    await this.patients.assertAccess(accountId, patientId);
    const today = qatarDate(now);
    const { from, to } = qatarDayRange(today);
    const rx = await this.prisma.prescription.findMany({
      where: { patientId, prescribedAt: { lt: to }, OR: [{ endsAt: null }, { endsAt: { gt: from } }] },
      include: { doseLogs: { where: { scheduledFor: { gte: from, lt: to } } } },
    });
    const doses: DoseDto[] = [];
    for (const p of rx) {
      for (const time of p.doseTimes) {
        const at = qatarInstant(today, time);
        doses.push({
          prescriptionId: p.id,
          drugName: p.drugName,
          dose: p.dose,
          instructions: p.instructions,
          time,
          scheduledFor: at.toISOString(),
          taken: p.doseLogs.some((l) => l.scheduledFor.getTime() === at.getTime()),
        });
      }
    }
    return doses.sort((a, b) => a.time.localeCompare(b.time) || a.drugName.localeCompare(b.drugName));
  }

  async markDose(accountId: string, patientId: string, input: MarkDoseInput): Promise<void> {
    await this.patients.assertAccess(accountId, patientId);
    const rx = await this.prisma.prescription.findFirst({ where: { id: input.prescriptionId, patientId } });
    if (!rx) throw new NotFoundException('Prescription not found');
    const scheduledFor = new Date(input.scheduledFor);
    const valid = rx.doseTimes.some((t) => qatarInstant(qatarDate(scheduledFor), t).getTime() === scheduledFor.getTime());
    if (!valid) throw new NotFoundException('No dose is scheduled at that time');
    if (input.taken) {
      await this.prisma.doseLog.upsert({
        where: { prescriptionId_scheduledFor: { prescriptionId: rx.id, scheduledFor } },
        create: { prescriptionId: rx.id, patientId, scheduledFor },
        update: {},
      });
    } else {
      await this.prisma.doseLog.deleteMany({ where: { prescriptionId: rx.id, scheduledFor } });
    }
  }

  async requestRefill(accountId: string, patientId: string, prescriptionId: string): Promise<void> {
    await this.patients.assertAccess(accountId, patientId);
    const rx = await this.prisma.prescription.findFirst({
      where: { id: prescriptionId, patientId },
      include: { refills: { where: { status: 'REQUESTED' } } },
    });
    if (!rx) throw new NotFoundException('Prescription not found');
    if (rx.refills.length > 0) throw new ConflictException('A refill is already waiting for the doctor.');
    await this.prisma.refillRequest.create({ data: { prescriptionId, requestedById: accountId } });
  }
}
