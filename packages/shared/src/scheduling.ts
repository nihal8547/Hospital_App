import { z } from 'zod';

export const visitType = z.enum(['IN_CLINIC', 'VIDEO']);
export type VisitType = z.infer<typeof visitType>;

export const paymentMethod = z.enum(['APPLE_PAY', 'QATAR_DEBIT', 'CARD', 'PAY_AT_CLINIC', 'INSURANCE']);
export type PaymentMethod = z.infer<typeof paymentMethod>;
export type PaymentStatus = 'NOT_REQUIRED' | 'UNPAID' | 'PAID' | 'REFUNDED';

export const practitionerQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  specialty: z.string().trim().min(1).optional(),
  branchId: z.uuid().optional(),
  language: z.string().trim().min(2).max(5).optional(),
});
export type PractitionerQuery = z.infer<typeof practitionerQuerySchema>;

export const slotQuerySchema = z.object({
  date: z.iso.date(),
});

export const holdSlotSchema = z.object({
  slotId: z.uuid(),
  patientId: z.uuid(),
  visitType: visitType.default('IN_CLINIC'),
});
export type HoldSlotInput = z.input<typeof holdSlotSchema>;

export const confirmAppointmentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  paymentMethod,
});
export type ConfirmAppointmentInput = z.infer<typeof confirmAppointmentSchema>;

export const rescheduleSchema = z.object({ slotId: z.uuid() });
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

export type AppointmentStatus = 'HELD' | 'BOOKED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';

export interface BranchDto {
  id: string;
  nameEn: string;
  nameAr: string | null;
  area: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface PractitionerDto {
  id: string;
  nameEn: string;
  nameAr: string | null;
  title: string;
  specialty: string;
  languages: string[];
  gender: 'MALE' | 'FEMALE';
  yearsExperience: number;
  feeQar: number;
  rating: number | null;
  reviewCount: number;
  offersVideo: boolean;
  slotMinutes: number;
  bio: string | null;
  nextAvailable: string | null;
  branch: BranchDto;
}

export interface SlotDto {
  id: string;
  startsAt: string;
  endsAt: string;
  available: boolean;
}

export interface AppointmentDto {
  id: string;
  status: AppointmentStatus;
  visitType: VisitType;
  startsAt: string;
  endsAt: string;
  holdExpiresAt: string | null;
  patient: { id: string; fullNameEn: string; fullNameAr: string | null };
  practitioner: { id: string; nameEn: string; nameAr: string | null; specialty: string };
  branch: BranchDto;
  reason: string | null;
  bookingRef: string | null;
  amountQar: number | null;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus;
  checkedInAt: string | null;
}

/** How long a slot stays reserved while the patient finishes booking. */
export const SLOT_HOLD_MINUTES = 5;
/** Free cancellation up to this many hours before the visit. */
export const CANCEL_CUTOFF_HOURS = 24;
