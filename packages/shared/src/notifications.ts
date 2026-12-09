import { z } from 'zod';

/** Patient app: turn WhatsApp updates on or off for the signed-in account. */
export const whatsappPreferenceSchema = z.object({ enabled: z.boolean() });
export type WhatsappPreferenceInput = z.infer<typeof whatsappPreferenceSchema>;

export interface WhatsappPreferenceDto {
  enabled: boolean;
  /** When the user last turned WhatsApp on, as ISO time. Kept as the consent record. */
  optedInAt: string | null;
}

/** n8n -> API: result of one send through Evolution API. */
export const notificationResultSchema = z.object({
  ok: z.boolean(),
  providerId: z.string().max(200).nullish(),
  error: z.string().max(500).nullish(),
});
export type NotificationResultInput = z.infer<typeof notificationResultSchema>;

/** n8n -> API: a WhatsApp message a patient sent to the clinic number. */
export const inboundWhatsappSchema = z.object({
  /** Sender number, digits only or with +, e.g. 97455123456. */
  from: z.string().trim().regex(/^\+?\d{8,15}$/),
  text: z.string().max(2000),
});
export type InboundWhatsappInput = z.infer<typeof inboundWhatsappSchema>;

/** One message n8n should send now. */
export interface ClaimedNotificationDto {
  id: string;
  /** Digits only, as Evolution API expects, e.g. 97455123456. */
  number: string;
  text: string;
  kind: string;
}
