import { z } from 'zod';

export const practitionerQuerySchema = z.object({
  specialty: z.string().trim().min(1).optional(),
  branchId: z.string().uuid().optional(),
  language: z.string().trim().min(2).max(5).optional(),
});
export type PractitionerQuery = z.infer<typeof practitionerQuerySchema>;

export const slotQuerySchema = z.object({
  date: z.iso.date(),
});

export const holdSlotSchema = z.object({
  slotId: z.string().uuid(),
  patientId: z.string().uuid(),
});
export type HoldSlotInput = z.infer<typeof holdSlotSchema>;

export const confirmAppointmentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  paymentMethod: z.enum(['PAY_AT_CLINIC', 'ONLINE', 'INSURANCE']),
});
export type ConfirmAppointmentInput = z.infer<typeof confirmAppointmentSchema>;

export type AppointmentStatus = 'HELD' | 'BOOKED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';

export interface PractitionerDto {
  id: string;
  nameEn: string;
  nameAr: string | null;
  specialty: string;
  languages: string[];
  gender: 'MALE' | 'FEMALE';
  branch: { id: string; nameEn: string; nameAr: string | null };
}

export interface SlotDto {
  id: string;
  startsAt: string;
  endsAt: string;
}

export interface AppointmentDto {
  id: string;
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  holdExpiresAt: string | null;
  patientId: string;
  practitioner: { id: string; nameEn: string; specialty: string };
  branch: { id: string; nameEn: string };
  reason: string | null;
}

/** How long a slot stays reserved while the patient finishes booking. */
export const SLOT_HOLD_MINUTES = 5;
