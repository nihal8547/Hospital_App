import type {
  AppointmentDto,
  AuthTokens,
  ConfirmAppointmentInput,
  CreatePatientInput,
  PatientDto,
  PractitionerDto,
  ReportDetailDto,
  ReportSummaryDto,
  SlotDto,
} from '@hospital/shared';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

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
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && accessToken) onUnauthorized?.();
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const message = typeof data?.message === 'string' ? data.message : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface PrescriptionDto {
  id: string;
  drugName: string;
  dose: string;
  frequency: string;
  durationDays: number | null;
  instructions: string | null;
  prescribedBy: string;
  prescribedAt: string;
  active: boolean;
}

export interface TrendPoint {
  reportId: string;
  issuedAt: string;
  value: string;
  unit: string | null;
  flag: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL' | null;
}

export const api = {
  requestOtp: (phone: string) => call<void>('POST', '/auth/otp/request', { phone }),
  verifyOtp: (phone: string, code: string) => call<AuthTokens>('POST', '/auth/otp/verify', { phone, code }),
  patients: () => call<PatientDto[]>('GET', '/me/patients'),
  createPatient: (input: CreatePatientInput) => call<PatientDto>('POST', '/me/patients', input),
  practitioners: (specialty?: string) =>
    call<PractitionerDto[]>('GET', `/practitioners${specialty ? `?specialty=${encodeURIComponent(specialty)}` : ''}`),
  slots: (practitionerId: string, date: string) =>
    call<SlotDto[]>('GET', `/practitioners/${practitionerId}/slots?date=${date}`),
  hold: (slotId: string, patientId: string) => call<AppointmentDto>('POST', '/appointments/hold', { slotId, patientId }),
  confirm: (id: string, input: ConfirmAppointmentInput) => call<AppointmentDto>('POST', `/appointments/${id}/confirm`, input),
  cancel: (id: string) => call<AppointmentDto>('POST', `/appointments/${id}/cancel`),
  appointments: () => call<AppointmentDto[]>('GET', '/appointments'),
  reports: (patientId: string) => call<ReportSummaryDto[]>('GET', `/patients/${patientId}/reports`),
  report: (patientId: string, reportId: string) =>
    call<ReportDetailDto>('GET', `/patients/${patientId}/reports/${reportId}`),
  trend: (patientId: string, code: string) =>
    call<TrendPoint[]>('GET', `/patients/${patientId}/observations/${encodeURIComponent(code)}/trend`),
  prescriptions: (patientId: string) => call<PrescriptionDto[]>('GET', `/patients/${patientId}/prescriptions`),
};
