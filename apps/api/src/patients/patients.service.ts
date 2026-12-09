import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreatePatientInput, PatientDto } from '@hospital/shared';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForAccount(accountId: string): Promise<PatientDto[]> {
    const now = new Date();
    const links = await this.prisma.patientLink.findMany({
      where: { accountId },
      include: {
        patient: {
          include: {
            appointments: {
              where: { status: 'BOOKED', slot: { startsAt: { gt: now } } },
              include: { slot: true },
              orderBy: { slot: { startsAt: 'asc' } },
              take: 1,
            },
          },
        },
      },
    });
    // Own profile first, then family in the order they were added.
    links.sort((a, b) => Number(b.relationship === 'SELF') - Number(a.relationship === 'SELF') || a.consentAt.getTime() - b.consentAt.getTime());
    return links.map((l) => ({
      id: l.patient.id,
      fullNameEn: l.patient.fullNameEn,
      fullNameAr: l.patient.fullNameAr,
      dateOfBirth: l.patient.dateOfBirth.toISOString().slice(0, 10),
      gender: l.patient.gender,
      relationship: l.relationship,
      nextAppointmentAt: l.patient.appointments[0]?.slot.startsAt.toISOString() ?? null,
    }));
  }

  async create(accountId: string, input: CreatePatientInput): Promise<PatientDto> {
    if (input.relationship === 'SELF') {
      const existing = await this.prisma.patientLink.findFirst({ where: { accountId, relationship: 'SELF' } });
      if (existing) throw new ConflictException('This account already has its own profile.');
    }
    if (input.qid) {
      const linked = await this.linkExistingRecord(accountId, input);
      if (linked) return linked;
    }
    const patient = await this.prisma.patient.create({
      data: {
        fullNameEn: input.fullNameEn,
        fullNameAr: input.fullNameAr ?? null,
        dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00Z`),
        gender: input.gender,
        qid: input.qid ?? null,
        links: { create: { accountId, relationship: input.relationship } },
      },
    });
    return {
      id: patient.id,
      fullNameEn: patient.fullNameEn,
      fullNameAr: patient.fullNameAr,
      dateOfBirth: input.dateOfBirth,
      gender: patient.gender,
      relationship: input.relationship,
      nextAppointmentAt: null,
    };
  }

  /**
   * A clinic record with this QID may already exist (for example, imported from
   * the hospital EMR). Link it only when the date of birth matches AND the
   * record's phone number is this account's number. Anything less could hand
   * one person's records to someone who only knows their QID.
   */
  private async linkExistingRecord(accountId: string, input: CreatePatientInput): Promise<PatientDto | null> {
    const existing = await this.prisma.patient.findUnique({ where: { qid: input.qid! }, include: { links: true } });
    if (!existing) return null;
    if (existing.links.some((l) => l.accountId === accountId)) {
      throw new ConflictException('This person is already in your profiles.');
    }
    const account = await this.prisma.account.findUniqueOrThrow({ where: { id: accountId } });
    const dobMatches = existing.dateOfBirth.toISOString().slice(0, 10) === input.dateOfBirth;
    if (!dobMatches || !existing.phone || existing.phone !== account.phone) {
      throw new ConflictException(
        'We found a clinic record with this QID but could not confirm it belongs to you. Please ask the clinic front desk to link it.',
      );
    }
    await this.prisma.patientLink.create({ data: { accountId, patientId: existing.id, relationship: input.relationship } });
    return {
      id: existing.id,
      fullNameEn: existing.fullNameEn,
      fullNameAr: existing.fullNameAr,
      dateOfBirth: input.dateOfBirth,
      gender: existing.gender,
      relationship: input.relationship,
      nextAppointmentAt: null,
    };
  }

  /**
   * Throws 404 unless the account may act for this patient. 404 rather than 403,
   * so a caller cannot learn which patient ids exist.
   */
  async assertAccess(accountId: string, patientId: string): Promise<void> {
    const link = await this.prisma.patientLink.findUnique({
      where: { accountId_patientId: { accountId, patientId } },
    });
    if (!link) throw new NotFoundException('Patient not found');
  }
}
