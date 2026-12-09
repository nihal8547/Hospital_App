import { z } from 'zod';

/** Qatar ID (QID): 11 digits. */
export const qid = z.string().regex(/^\d{11}$/, 'QID has 11 digits');

export const relationship = z.enum(['SELF', 'CHILD', 'SPOUSE', 'PARENT', 'OTHER']);
export type Relationship = z.infer<typeof relationship>;

export const createPatientSchema = z.object({
  fullNameEn: z.string().trim().min(2).max(120),
  fullNameAr: z.string().trim().max(120).optional(),
  dateOfBirth: z.iso.date(),
  gender: z.enum(['MALE', 'FEMALE']),
  qid: qid.optional(),
  relationship,
});
export type CreatePatientInput = z.infer<typeof createPatientSchema>;

export interface PatientDto {
  id: string;
  fullNameEn: string;
  fullNameAr: string | null;
  dateOfBirth: string;
  gender: 'MALE' | 'FEMALE';
  relationship: Relationship;
  nextAppointmentAt: string | null;
}

export interface AccountDto {
  id: string;
  phone: string;
  language: 'ar' | 'en';
  unreadNotifications: number;
}

export const updateAccountSchema = z.object({ language: z.enum(['ar', 'en']) });
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export interface HomeDto {
  nextAppointment: import('./scheduling.js').AppointmentDto | null;
  doses: import('./medicines.js').DoseDto[];
  latestLab: {
    reportId: string;
    title: string;
    issuedAt: string;
    observation: import('./results.js').ObservationDto;
    /** Up to 6 past numeric values of the same test, oldest first. */
    trend: number[];
  } | null;
  unreadNotifications: number;
}
