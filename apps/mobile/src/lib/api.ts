import type {
  AccountDto,
  AppointmentDto,
  AuthTokens,
  ConfirmAppointmentInput,
  CreatePatientInput,
  DoseDto,
  HomeDto,
  NotificationDto,
  PatientDto,
  PractitionerDto,
  PrescriptionDto,
  ReportDetailDto,
  ReportSummaryDto,
  SlotDto,
  TrendPoint,
  VisitType,
} from '@hospital/shared';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setOnUnauthorized(handler: () => void) {
  onUnauthorized = handler;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  }
  if (res.status === 401 && accessToken) onUnauthorized?.();
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const message = typeof data?.message === 'string' ? data.message : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

/** Every call the app makes. Screens never build URLs themselves. */
export const api = {
  requestOtp: (phone: string) => call<void>('POST', '/auth/otp/request', { phone }),
  verifyOtp: (phone: string, code: string) => call<AuthTokens>('POST', '/auth/otp/verify', { phone, code }),

  me: () => call<AccountDto>('GET', '/me'),
  setLanguage: (language: 'ar' | 'en') => call<AccountDto>('PATCH', '/me', { language }),
  whatsapp: () => call<{ enabled: boolean }>('GET', '/me/whatsapp'),
  setWhatsapp: (enabled: boolean) => call<{ enabled: boolean }>('PUT', '/me/whatsapp', { enabled }),

  patients: () => call<PatientDto[]>('GET', '/me/patients'),
  createPatient: (input: CreatePatientInput) => call<PatientDto>('POST', '/me/patients', input),
  home: (patientId: string) => call<HomeDto>('GET', `/patients/${patientId}/home`),

  practitioners: (q?: string, specialty?: string) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (specialty) params.set('specialty', specialty);
    const qs = params.toString();
    return call<PractitionerDto[]>('GET', `/practitioners${qs ? `?${qs}` : ''}`);
  },
  practitioner: (id: string) => call<PractitionerDto>('GET', `/practitioners/${id}`),
  slots: (practitionerId: string, date: string) => call<SlotDto[]>('GET', `/practitioners/${practitionerId}/slots?date=${date}`),
  hold: (slotId: string, patientId: string, visitType: VisitType) => call<AppointmentDto>('POST', '/appointments/hold', { slotId, patientId, visitType }),
  confirm: (id: string, input: ConfirmAppointmentInput) => call<AppointmentDto>('POST', `/appointments/${id}/confirm`, input),
  cancel: (id: string) => call<AppointmentDto>('POST', `/appointments/${id}/cancel`),
  reschedule: (id: string, slotId: string) => call<AppointmentDto>('POST', `/appointments/${id}/reschedule`, { slotId }),
  appointments: () => call<AppointmentDto[]>('GET', '/appointments'),
  appointment: (id: string) => call<AppointmentDto>('GET', `/appointments/${id}`),

  reports: (patientId: string) => call<ReportSummaryDto[]>('GET', `/patients/${patientId}/reports`),
  report: (patientId: string, reportId: string) => call<ReportDetailDto>('GET', `/patients/${patientId}/reports/${reportId}`),
  trend: (patientId: string, code: string) => call<TrendPoint[]>('GET', `/patients/${patientId}/observations/${enc(code)}/trend`),

  prescriptions: (patientId: string) => call<PrescriptionDto[]>('GET', `/patients/${patientId}/prescriptions`),
  doses: (patientId: string) => call<DoseDto[]>('GET', `/patients/${patientId}/doses/today`),
  markDose: (patientId: string, prescriptionId: string, scheduledFor: string, taken: boolean) =>
    call<void>('POST', `/patients/${patientId}/doses`, { prescriptionId, scheduledFor, taken }),
  refill: (patientId: string, prescriptionId: string) => call<void>('POST', `/patients/${patientId}/prescriptions/${prescriptionId}/refill`),

  notifications: () => call<NotificationDto[]>('GET', '/notifications'),
  readAll: () => call<void>('POST', '/notifications/read-all'),
  read: (id: string) => call<void>('POST', `/notifications/${id}/read`),
};

/** Query keys in one place so a mutation refreshes only what it changed. */
export const keys = {
  me: ['me'] as const,
  patients: ['patients'] as const,
  home: (p: string) => ['home', p] as const,
  doctors: (q: string, s: string) => ['doctors', q, s] as const,
  doctor: (id: string) => ['doctor', id] as const,
  slots: (id: string, date: string) => ['slots', id, date] as const,
  appointments: ['appointments'] as const,
  appointment: (id: string) => ['appointment', id] as const,
  reports: (p: string) => ['reports', p] as const,
  report: (p: string, r: string) => ['report', p, r] as const,
  trend: (p: string, c: string) => ['trend', p, c] as const,
  prescriptions: (p: string) => ['prescriptions', p] as const,
  doses: (p: string) => ['doses', p] as const,
  notifications: ['notifications'] as const,
  whatsapp: ['whatsapp'] as const,
};
