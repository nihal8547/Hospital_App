import { z } from 'zod';

export type StaffRole = 'ADMIN' | 'DOCTOR' | 'NURSE' | 'FRONT_DESK' | 'LAB';

export const staffLoginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(200),
});
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;

export interface StaffMeDto {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  practitionerId: string | null;
}

export const releaseReportSchema = z.object({
  doctorNote: z.string().trim().max(1000).optional(),
});
export type ReleaseReportInput = z.infer<typeof releaseReportSchema>;

export const createReportSchema = z.object({
  patientId: z.uuid(),
  title: z.string().trim().min(2).max(120),
  category: z.enum(['LAB', 'RADIOLOGY', 'OTHER']),
  orderedBy: z.string().trim().max(120).optional(),
  issuedAt: z.iso.datetime().optional(),
  observations: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(40),
        name: z.string().trim().min(1).max(120),
        value: z.string().trim().min(1).max(40),
        unit: z.string().trim().max(20).optional(),
        referenceLow: z.number().optional(),
        referenceHigh: z.number().optional(),
      }),
    )
    .max(100),
});
export type CreateReportInput = z.infer<typeof createReportSchema>;

export const generateSlotsSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  /** "09:00" Qatar time */
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  /** 0 = Sunday ... 6 = Saturday */
  weekdays: z.array(z.number().int().min(0).max(6)).min(1),
});
export type GenerateSlotsInput = z.infer<typeof generateSlotsSchema>;

export const appointmentActionSchema = z.enum(['check-in', 'complete', 'no-show']);
export type AppointmentAction = z.infer<typeof appointmentActionSchema>;

export interface StaffAppointmentDto {
  id: string;
  status: string;
  visitType: string;
  startsAt: string;
  patient: { id: string; fullNameEn: string; mrn: string | null; qid: string | null };
  practitioner: { id: string; nameEn: string };
  branch: { nameEn: string };
  reason: string | null;
  bookingRef: string | null;
  paymentStatus: string;
  paymentMethod: string | null;
  amountQar: number | null;
  checkedInAt: string | null;
}

export interface StaffReportDto {
  id: string;
  title: string;
  category: string;
  issuedAt: string;
  releasedAt: string | null;
  orderedBy: string | null;
  patient: { id: string; fullNameEn: string; mrn: string | null };
  observations: {
    name: string;
    value: string;
    unit: string | null;
    flag: string | null;
    referenceLow: number | null;
    referenceHigh: number | null;
  }[];
}
