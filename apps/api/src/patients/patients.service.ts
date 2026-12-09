import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreatePatientInput, PatientDto } from '@hospital/shared';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForAccount(accountId: string): Promise<PatientDto[]> {
    const links = await this.prisma.patientLink.findMany({
      where: { accountId },
      include: { patient: true },
      orderBy: { consentAt: 'asc' },
    });
    return links.map((l) => ({
      id: l.patient.id,
      fullNameEn: l.patient.fullNameEn,
      fullNameAr: l.patient.fullNameAr,
      dateOfBirth: l.patient.dateOfBirth.toISOString().slice(0, 10),
      gender: l.patient.gender,
      relationship: l.relationship,
    }));
  }

  async create(accountId: string, input: CreatePatientInput): Promise<PatientDto> {
    if (input.relationship === 'SELF') {
      const existing = await this.prisma.patientLink.findFirst({ where: { accountId, relationship: 'SELF' } });
      if (existing) throw new ConflictException('This account already has its own profile.');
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
