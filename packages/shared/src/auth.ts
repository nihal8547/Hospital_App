import { z } from 'zod';

/** Qatar mobile numbers: +974 followed by 8 digits (3, 5, 6 or 7 first). */
export const qatarPhone = z
  .string()
  .trim()
  .regex(/^\+974[3567]\d{7}$/, 'Enter a Qatar mobile number like +97455123456');

export const requestOtpSchema = z.object({ phone: qatarPhone });
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;

export const verifyOtpSchema = z.object({
  phone: qatarPhone,
  code: z.string().regex(/^\d{6}$/, 'The code has 6 digits'),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export interface AuthTokens {
  accessToken: string;
  expiresIn: number;
}
