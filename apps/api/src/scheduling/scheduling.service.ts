import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  CANCEL_CUTOFF_HOURS,
  SLOT_HOLD_MINUTES,
  type AppointmentDto,
  type ConfirmAppointmentInput,
  type PaymentMethod,
  type PractitionerDto,
  type PractitionerQuery,
  type SlotDto,
} from '@hospital/shared';
import { Prisma } from '../generated/prisma/client.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../payments/payment.gateway.js';
import { WebhooksService } from '../integrations/webhooks.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { appointmentInclude, occupyingSlot, toAppointmentDto, toPractitionerDto, type AppointmentRow } from './mappers.js';
import { qatarDayRange } from './qatar-time.js';

const ONLINE_METHODS: PaymentMethod[] = ['APPLE_PAY', 'QATAR_DEBIT', 'CARD'];

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function bookingRef(): string {
  return `QA-${randomInt(10_000, 100_000)}`;
}

function whenText(a: AppointmentRow): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Qatar',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(a.slot.startsAt);
}

@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
    private readonly inbox: InboxService,
    @Inject(PAYMENT_GATEWAY) private readonly payments: PaymentGateway,
    private readonly webhooks: WebhooksService,
  ) {}

  private async nextFree(practitionerIds: string[], now: Date): Promise<Map<string, Date>> {
    if (practitionerIds.length === 0) return new Map();
    const rows = await this.prisma.slot.groupBy({
      by: ['practitionerId'],
      where: { practitionerId: { in: practitionerIds }, startsAt: { gt: now }, appointments: { none: occupyingSlot(now) } },
      _min: { startsAt: true },
    });
    return new Map(rows.filter((r) => r._min.startsAt).map((r) => [r.practitionerId, r._min.startsAt!]));
  }

  async listPractitioners(query: PractitionerQuery, now = new Date()): Promise<PractitionerDto[]> {
    const q = query.q?.trim();
    const rows = await this.prisma.practitioner.findMany({
      where: {
        active: true,
        ...(query.specialty ? { specialty: { equals: query.specialty, mode: 'insensitive' } } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.language ? { languages: { has: query.language } } : {}),
        ...(q
          ? {
              OR: [
                { nameEn: { contains: q, mode: 'insensitive' } },
                { nameAr: { contains: q } },
                { specialty: { contains: q, mode: 'insensitive' } },
                { branch: { nameEn: { contains: q, mode: 'insensitive' } } },
                { branch: { area: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: { branch: true },
      orderBy: { nameEn: 'asc' },
    });
    const next = await this.nextFree(rows.map((r) => r.id), now);
    return rows.map((p) => toPractitionerDto(p, next.get(p.id) ?? null));
  }

  async getPractitioner(id: string, now = new Date()): Promise<PractitionerDto> {
    const p = await this.prisma.practitioner.findFirst({ where: { id, active: true }, include: { branch: true } });
    if (!p) throw new NotFoundException('Doctor not found');
    const next = await this.nextFree([id], now);
    return toPractitionerDto(p, next.get(id) ?? null);
  }

  /** All future slots of one practitioner on one Qatar day, marked free or taken. */
  async daySlots(practitionerId: string, date: string, now = new Date()): Promise<SlotDto[]> {
    const { from, to } = qatarDayRange(date);
    const slots = await this.prisma.slot.findMany({
      where: { practitionerId, startsAt: { gte: from > now ? from : now, lt: to } },
      include: { appointments: { where: occupyingSlot(now), select: { id: true } } },
      orderBy: { startsAt: 'asc' },
    });
    return slots.map((s) => ({
      id: s.id,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      available: s.appointments.length === 0,
    }));
  }

  /**
   * Reserve a slot for a few minutes while the patient finishes booking.
   * The partial unique index on Appointment(slotId) guarantees only one
   * active hold or booking per slot, even under concurrent requests.
   */
  async hold(
    accountId: string,
    input: { slotId: string; patientId: string; visitType: 'IN_CLINIC' | 'VIDEO' },
    now = new Date(),
  ): Promise<AppointmentDto> {
    await this.patients.assertAccess(accountId, input.patientId);
    const slot = await this.prisma.slot.findUnique({ where: { id: input.slotId }, include: { practitioner: true } });
    if (!slot) throw new NotFoundException('Slot not found');
    if (slot.startsAt <= now) throw new BadRequestException('This time has already passed.');
    if (input.visitType === 'VIDEO' && !slot.practitioner.offersVideo) {
      throw new BadRequestException('This doctor does not offer video visits.');
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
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
            visitType: input.visitType,
            amountQar: slot.practitioner.feeQar,
            holdExpiresAt: new Date(now.getTime() + SLOT_HOLD_MINUTES * 60 * 1000),
          },
          include: appointmentInclude,
        });
      });
      return toAppointmentDto(created);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Someone just took this slot. Please pick another time.');
      throw err;
    }
  }

  async confirm(accountId: string, appointmentId: string, input: ConfirmAppointmentInput, now = new Date()): Promise<AppointmentDto> {
    const appt = await this.getOwnedRow(accountId, appointmentId);
    if (appt.status !== 'HELD' || !appt.holdExpiresAt || appt.holdExpiresAt <= now) {
      throw new ConflictException('Your hold on this slot has expired. Please pick the time again.');
    }
    const amount = appt.amountQar ?? 0;
    let paymentStatus: 'PAID' | 'UNPAID' | 'NOT_REQUIRED' = amount === 0 ? 'NOT_REQUIRED' : 'UNPAID';
    let paymentRef: string | null = null;
    if (ONLINE_METHODS.includes(input.paymentMethod) && amount > 0) {
      const result = await this.payments.charge(amount, input.paymentMethod, `appointment ${appt.id}`);
      if (!result.ok) throw new BadRequestException('Payment did not go through. No money was taken.');
      paymentStatus = 'PAID';
      paymentRef = result.reference;
    }
    const updated = await this.prisma.appointment.updateMany({
      where: { id: appt.id, status: 'HELD', holdExpiresAt: { gt: now } },
      data: {
        status: 'BOOKED',
        holdExpiresAt: null,
        reason: input.reason ?? null,
        paymentMethod: input.paymentMethod,
        paymentStatus,
        paymentRef,
        bookingRef: bookingRef(),
      },
    });
    if (updated.count !== 1) {
      if (paymentRef) await this.payments.refund(paymentRef, amount);
      throw new ConflictException('Your hold on this slot has expired. Please pick the time again.');
    }
    const row = await this.getOwnedRow(accountId, appointmentId);
    await this.inbox.notifyPatient(row.patientId, {
      kind: 'APPOINTMENT',
      title: 'Appointment confirmed',
      body: `${row.slot.practitioner.nameEn}, ${whenText(row)} at ${row.slot.branch.nameEn}. Ref ${row.bookingRef}.`,
      link: `/appointments/${row.id}`,
      patientId: row.patientId,
    });
    if (paymentStatus === 'PAID') {
      await this.inbox.notifyAccount(accountId, {
        kind: 'PAYMENT',
        title: 'Payment received',
        body: `QAR ${amount} for booking ${row.bookingRef}.`,
        link: `/appointments/${row.id}`,
        patientId: row.patientId,
      });
    }
    await this.webhooks.emit('appointment.booked', { patientId: row.patientId, appointmentId: row.id });
    return toAppointmentDto(row);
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
    let paymentStatus = appt.paymentStatus;
    if (appt.paymentStatus === 'PAID' && appt.paymentRef) {
      await this.payments.refund(appt.paymentRef, appt.amountQar ?? 0);
      paymentStatus = 'REFUNDED';
    }
    const row = await this.prisma.appointment.update({
      where: { id: appt.id },
      data: { status: 'CANCELLED', cancelledAt: now, paymentStatus },
      include: appointmentInclude,
    });
    if (appt.status === 'BOOKED') {
      await this.inbox.notifyPatient(row.patientId, {
        kind: 'APPOINTMENT',
        title: 'Appointment cancelled',
        body: `${row.slot.practitioner.nameEn}, ${whenText(row)}.${paymentStatus === 'REFUNDED' ? ` QAR ${row.amountQar} will be refunded.` : ''}`,
        link: `/appointments/${row.id}`,
        patientId: row.patientId,
      });
    }
    if (appt.status === 'BOOKED') await this.webhooks.emit('appointment.cancelled', { patientId: row.patientId, appointmentId: row.id });
    return toAppointmentDto(row);
  }

  /** Move a booking to another slot of the same doctor. Payment carries over. */
  async reschedule(accountId: string, appointmentId: string, slotId: string, now = new Date()): Promise<AppointmentDto> {
    const appt = await this.getOwnedRow(accountId, appointmentId);
    if (appt.status !== 'BOOKED') throw new ConflictException('Only booked appointments can be moved.');
    const cutoff = new Date(appt.slot.startsAt.getTime() - CANCEL_CUTOFF_HOURS * 60 * 60 * 1000);
    if (now > cutoff) {
      throw new ConflictException(`Appointments can be moved up to ${CANCEL_CUTOFF_HOURS} hours before. Please call the clinic.`);
    }
    const slot = await this.prisma.slot.findUnique({ where: { id: slotId } });
    if (!slot || slot.practitionerId !== appt.slot.practitionerId) throw new NotFoundException('Slot not found');
    if (slot.startsAt <= now) throw new BadRequestException('This time has already passed.');
    try {
      const moved = await this.prisma.$transaction(async (tx) => {
        await tx.appointment.updateMany({
          where: { slotId: slot.id, status: 'HELD', holdExpiresAt: { lte: now } },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        await tx.appointment.update({ where: { id: appt.id }, data: { status: 'CANCELLED', cancelledAt: now } });
        return tx.appointment.create({
          data: {
            slotId: slot.id,
            patientId: appt.patientId,
            bookedById: accountId,
            status: 'BOOKED',
            visitType: appt.visitType,
            reason: appt.reason,
            amountQar: appt.amountQar,
            paymentMethod: appt.paymentMethod,
            paymentStatus: appt.paymentStatus,
            paymentRef: appt.paymentRef,
            bookingRef: bookingRef(),
          },
          include: appointmentInclude,
        });
      });
      await this.inbox.notifyPatient(moved.patientId, {
        kind: 'APPOINTMENT',
        title: 'Appointment moved',
        body: `${moved.slot.practitioner.nameEn}, now ${whenText(moved)}. Ref ${moved.bookingRef}.`,
        link: `/appointments/${moved.id}`,
        patientId: moved.patientId,
      });
      await this.webhooks.emit('appointment.cancelled', { patientId: moved.patientId, appointmentId: appointmentId });
      await this.webhooks.emit('appointment.booked', { patientId: moved.patientId, appointmentId: moved.id });
      return toAppointmentDto(moved);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Someone just took this slot. Please pick another time.');
      throw err;
    }
  }

  async listForAccount(accountId: string): Promise<AppointmentDto[]> {
    const rows = await this.prisma.appointment.findMany({
      where: { patient: { links: { some: { accountId } } }, status: { in: ['BOOKED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] } },
      include: appointmentInclude,
      orderBy: { slot: { startsAt: 'desc' } },
      take: 100,
    });
    return rows.map(toAppointmentDto);
  }

  async getOwned(accountId: string, appointmentId: string): Promise<AppointmentDto> {
    return toAppointmentDto(await this.getOwnedRow(accountId, appointmentId));
  }

  private async getOwnedRow(accountId: string, appointmentId: string): Promise<AppointmentRow> {
    const row = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, patient: { links: { some: { accountId } } } },
      include: appointmentInclude,
    });
    if (!row) throw new NotFoundException('Appointment not found');
    return row;
  }
}
