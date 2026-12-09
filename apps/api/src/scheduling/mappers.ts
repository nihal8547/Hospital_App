import type { AppointmentDto, BranchDto, PractitionerDto } from '@hospital/shared';
import type { Prisma } from '../generated/prisma/client.js';

export const appointmentInclude = {
  slot: { include: { practitioner: true, branch: true } },
  patient: true,
} satisfies Prisma.AppointmentInclude;

export type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;
type BranchRow = Prisma.BranchGetPayload<object>;
type PractitionerRow = Prisma.PractitionerGetPayload<{ include: { branch: true } }>;

export function toBranchDto(b: BranchRow): BranchDto {
  return { id: b.id, nameEn: b.nameEn, nameAr: b.nameAr, area: b.area, latitude: b.latitude, longitude: b.longitude };
}

export function toPractitionerDto(p: PractitionerRow, nextAvailable: Date | null): PractitionerDto {
  return {
    id: p.id,
    nameEn: p.nameEn,
    nameAr: p.nameAr,
    title: p.title,
    specialty: p.specialty,
    languages: p.languages,
    gender: p.gender,
    yearsExperience: p.yearsExperience,
    feeQar: p.feeQar,
    rating: p.rating,
    reviewCount: p.reviewCount,
    offersVideo: p.offersVideo,
    slotMinutes: p.slotMinutes,
    bio: p.bio,
    nextAvailable: nextAvailable?.toISOString() ?? null,
    branch: toBranchDto(p.branch),
  };
}

export function toAppointmentDto(a: AppointmentRow): AppointmentDto {
  return {
    id: a.id,
    status: a.status,
    visitType: a.visitType,
    startsAt: a.slot.startsAt.toISOString(),
    endsAt: a.slot.endsAt.toISOString(),
    holdExpiresAt: a.holdExpiresAt?.toISOString() ?? null,
    patient: { id: a.patient.id, fullNameEn: a.patient.fullNameEn, fullNameAr: a.patient.fullNameAr },
    practitioner: {
      id: a.slot.practitioner.id,
      nameEn: a.slot.practitioner.nameEn,
      nameAr: a.slot.practitioner.nameAr,
      specialty: a.slot.practitioner.specialty,
    },
    branch: toBranchDto(a.slot.branch),
    reason: a.reason,
    bookingRef: a.bookingRef,
    amountQar: a.amountQar,
    paymentMethod: a.paymentMethod,
    paymentStatus: a.paymentStatus,
    checkedInAt: a.checkedInAt?.toISOString() ?? null,
  };
}

/** Appointments that occupy their slot right now. */
export const occupyingSlot = (now: Date) => ({
  OR: [{ status: 'BOOKED' as const }, { status: 'HELD' as const, holdExpiresAt: { gt: now } }],
});
