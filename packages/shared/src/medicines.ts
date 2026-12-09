import { z } from 'zod';

export interface PrescriptionDto {
  id: string;
  drugName: string;
  dose: string;
  frequency: string;
  doseTimes: string[];
  durationDays: number | null;
  instructions: string | null;
  prescribedBy: string;
  prescribedAt: string;
  endsAt: string | null;
  daysLeft: number | null;
  active: boolean;
  refillsLeft: number;
  refillStatus: 'REQUESTED' | 'APPROVED' | 'REJECTED' | null;
}

export interface DoseDto {
  prescriptionId: string;
  drugName: string;
  dose: string;
  instructions: string | null;
  /** "08:00" in Qatar time. */
  time: string;
  scheduledFor: string;
  taken: boolean;
}

export const markDoseSchema = z.object({
  prescriptionId: z.uuid(),
  scheduledFor: z.iso.datetime(),
  taken: z.boolean(),
});
export type MarkDoseInput = z.infer<typeof markDoseSchema>;
