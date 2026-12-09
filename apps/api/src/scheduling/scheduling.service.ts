import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  SLOT_HOLD_MINUTES,
  type AppointmentDto,
  type ConfirmAppointmentInput,
  type HoldSlotInput,
  type PractitionerDto,
  type PractitionerQuery,
  type SlotDto,
} from '@hospital/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PatientsService } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { qatarDayRange } from './qatar-time.js';

/** Patients may cancel up to this many hours before the visit. */
export const CANCEL_CUTOFF_HOURS = 2;

const appointmentInclude = {
  slot: { include: { practitioner: true, branch: true } },
} satisfies Prisma.AppointmentInclude;

type AppointmentWithSlot = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

function toDto(a: AppointmentWithSlot): AppointmentDto {
  return {
    id: a.id,
    status: a.status,
    startsAt: a.slot.startsAt.toISOString(),
    endsAt: a.slot.endsAt.toISOString(),
    holdExpiresAt: a.holdExpiresAt?.toISOString() ?? null,
    patientId: a.patientId,
    practitioner: { id: a.slot.practitioner.id, nameEn: a.slot.practitioner.nameEn, specialty: a.slot.practitioner.specialty },
    branch: { id: a.slot.branch.id, nameEn: a.slot.branch.nameEn },
    reason: a.reason,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
  ) {}

  async listPractitioners(query: PractitionerQuery): Promise<PractitionerDto[]> {
    const rows = await this.prisma.practitioner.findMany({
      where: {
        active: true,
        ...(query.specialty ? { specialty: { equals: query.specialty, mode: 'insensitive' } } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.language ? { languages: { has: query.language } } : {}),
      },
      include: { branch: true },
      orderBy: { nameEn: 'asc' },
    });
    return rows.map((p) => ({
      id: p.id,
      nameEn: p.nameEn,
      nameAr: p.nameAr,
      specialty: p.specialty,
      languages: p.languages,
      gender: p.gender,
      branch: { id: p.branch.id, nameEn: p.branch.nameEn, nameAr: p.branch.nameAr },
    }));
  }

  /** Free slots for one practitioner on one Qatar calendar day. */
  async freeSlots(practitionerId: string, date: string, now = new Date()): Promise<SlotDto[]> {
    const { from, to } = qatarDayRange(date);
    const slots = await this.prisma.slot.findMany({
      where: {
        practitionerId,
        startsAt: { gte: from > now ? from : now, lt: to },
        appointments: {
          none: {
            OR: [{ status: 'BOOKED' }, { status: 'HELD', holdExpiresAt: { gt: now } }],
          },
        },
      },
      orderBy: { startsAt: 'asc' },
    });
    return slots.map((s) => ({ id: s.id, startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() }));
  }

  /**
   * Reserve a slot for a few minutes while the patient finishes booking.
   * The partial unique index on Appointment(slotId) guarantees only one
   * active hold or booking per slot, even under concurrent requests.
   */
  async hold(accountId: string, input: HoldSlotInput, now = new Date()): Promise<AppointmentDto> {
    await this.patients.assertAccess(accountId, input.patientId);
    const slot = await this.prisma.slot.findUnique({ where: { id: input.slotId } });
    if (!slot) throw new NotFoundException('Slot not found');
    if (slot.startsAt <= now) throw new BadRequestException('This time has already passed.');

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // Release holds that have run out on this slot, and any other hold this account still has open.
        await tx.appointment.updateMany({
          where: {
            status: 'HELD',
            OR: [{ slotId: slot.id, holdExpiresAt: { lte: now } }, { bookedById: accountId }],
          },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        return tx.appointment.create({
          data: {
            slotId: slot.id,
            patientId: input.patientId,
            bookedById: accountId,
            status: 'HELD',
            holdExpiresAt: new Date(now.getTime() + SLOT_HOLD_MINUTES * 60 * 1000),
          },
          include: appointmentInclude,
        });
      });
      return toDto(created);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Someone just took this slot. Please pick another time.');
      throw err;
    }
  }

  async confirm(
    accountId: string,
    appointmentId: string,
    input: ConfirmAppointmentInput,
    now = new Date(),
  ): Promise<AppointmentDto> {
    if (input.paymentMethod === 'ONLINE') {
      throw new BadRequestException('Online payment is not available yet. Choose pay at clinic or insurance.');
    }
    const updated = await this.prisma.appointment.updateMany({
      where: { id: appointmentId, bookedById: accountId, status: 'HELD', holdExpiresAt: { gt: now } },
      data: {
        status: 'BOOKED',
        holdExpiresAt: null,
        reason: input.reason ?? null,
        paymentMethod: input.paymentMethod,
      },
    });
    if (updated.count !== 1) {
      throw new ConflictException('Your hold on this slot has expired. Please pick the time again.');
    }
    return this.getOwned(accountId, appointmentId);
  }

  async cancel(accountId: string, appointmentId: string, now = new Date()): Promise<AppointmentDto> {
    const appt = await this.getOwnedRow(accountId, appointmentId);
    if (appt.status !== 'BOOKED' && appt.status !== 'HELD') {
      throw new ConflictException('This appointment cannot be cancelled.');
    }
    const cutoff = new Date(appt.slot.startsAt.getTime() - CANCEL_CUTOFF_HOURS * 60 * 60 * 1000);
    if (appt.status === 'BOOKED' && now > cutoff) {
      throw new ConflictException(`Appointments can be cancelled up to ${CANCEL_CUTOFF_HOURS} hours before. Please call the clinic.`);
    }
    const row = await this.prisma.appointment.update({
      where: { id: appt.id },
      data: { status: 'CANCELLED', cancelledAt: now },
      include: appointmentInclude,
    });
    return toDto(row);
  }

  async listForAccount(accountId: string): Promise<AppointmentDto[]> {
    const rows = await this.prisma.appointment.findMany({
      where: { patient: { links: { some: { accountId } } }, status: { in: ['BOOKED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] } },
      include: appointmentInclude,
      orderBy: { slot: { startsAt: 'desc' } },
      take: 100,
    });
    return rows.map(toDto);
  }

  private async getOwnedRow(accountId: string, appointmentId: string): Promise<AppointmentWithSlot> {
    const row = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, patient: { links: { some: { accountId } } } },
      include: appointmentInclude,
    });
    if (!row) throw new NotFoundException('Appointment not found');
    return row;
  }

  private async getOwned(accountId: string, appointmentId: string): Promise<AppointmentDto> {
    return toDto(await this.getOwnedRow(accountId, appointmentId));
  }
}
