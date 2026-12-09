import { z } from 'zod';

export const emrAuthType = z.enum(['NONE', 'BEARER', 'API_KEY', 'BASIC', 'OAUTH2_CLIENT_CREDENTIALS']);
export const syncSchedule = z.enum(['MANUAL', 'HOURLY', 'DAILY']);

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,32}$/, 'Short name: 2-32 letters, digits or -');
const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.url().max(500).optional());

/** Create or edit a connection. Secrets are write-only: leave authSecret empty to keep the saved one. */
export const emrConnectionSchema = z.object({
  slug,
  name: z.string().trim().min(2).max(80),
  baseUrl: optionalUrl,
  authType: emrAuthType.default('NONE'),
  authHeader: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^[A-Za-z0-9-]{2,60}$/).optional()),
  authUser: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(200).optional()),
  authSecret: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(4000).optional()),
  tokenUrl: optionalUrl,
  scope: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(500).optional()),
  syncSchedule: syncSchedule.default('MANUAL'),
  inboundEnabled: z.boolean().default(false),
  active: z.boolean().default(true),
});
export type EmrConnectionInput = z.input<typeof emrConnectionSchema>;

export interface EmrConnectionDto {
  id: string;
  slug: string;
  name: string;
  baseUrl: string | null;
  authType: z.infer<typeof emrAuthType>;
  authHeader: string | null;
  authUser: string | null;
  hasSecret: boolean;
  tokenUrl: string | null;
  scope: string | null;
  syncSchedule: z.infer<typeof syncSchedule>;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  inboundEnabled: boolean;
  hasWebhookSecret: boolean;
  /** Path on our API the other system posts to. */
  webhookPath: string;
  active: boolean;
}

/** Scopes an outside system can get on our API. */
export const API_SCOPES = ['patients.read', 'results.read', 'medicines.read', 'appointments.read'] as const;
export const apiScope = z.enum(API_SCOPES);
export const apiClientSchema = z.object({
  name: z.string().trim().min(2).max(80),
  scopes: z.array(apiScope).min(1),
});
export type ApiClientInput = z.infer<typeof apiClientSchema>;

export interface ApiClientDto {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  active: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Events we send to outbound webhooks. Payloads hold ids and API links only. */
export const WEBHOOK_EVENTS = ['report.released', 'appointment.booked', 'appointment.cancelled', 'webhook.test'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
export const webhookSubscriptionSchema = z.object({
  name: z.string().trim().min(2).max(80),
  url: z.url().max(500),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
});
export type WebhookSubscriptionInput = z.infer<typeof webhookSubscriptionSchema>;

export interface WebhookSubscriptionDto {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
  recent: { id: string; event: string; status: string; attempts: number; responseCode: number | null; createdAt: string; lastError: string | null }[];
}

/** Returned once, when a key or secret is created or rotated. */
export interface OneTimeSecretDto {
  id: string;
  secret: string;
}
