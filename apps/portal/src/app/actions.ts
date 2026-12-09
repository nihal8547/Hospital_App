'use server';

import type { AppointmentAction, CreateReportInput } from '@hospital/shared';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ApiError, TOKEN_COOKIE, publicLogin, staffApi } from '@/lib/api';

export interface ActionState {
  ok?: boolean;
  message?: string;
}

const fail = (e: unknown): ActionState => ({ ok: false, message: e instanceof ApiError ? e.message : 'Something went wrong.' });
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const { accessToken, expiresIn } = await publicLogin(str(form, 'email'), String(form.get('password') ?? ''));
    (await cookies()).set(TOKEN_COOKIE, accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: expiresIn,
    });
  } catch (e) {
    return fail(e);
  }
  redirect('/');
}

export async function logout(): Promise<void> {
  (await cookies()).delete(TOKEN_COOKIE);
  redirect('/login');
}

export async function appointmentAction(id: string, action: AppointmentAction): Promise<ActionState> {
  try {
    await staffApi(`/staff/appointments/${id}/${action}`, { method: 'POST' });
    revalidatePath('/');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function releaseReport(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const doctorNote = str(form, 'doctorNote');
    await staffApi(`/staff/reports/${id}/release`, { method: 'POST', body: { doctorNote: doctorNote || undefined } });
    revalidatePath('/results');
    return { ok: true, message: 'Released. The patient has been notified.' };
  } catch (e) {
    return fail(e);
  }
}

export async function createReport(_: ActionState, form: FormData): Promise<ActionState> {
  const observations: CreateReportInput['observations'] = [];
  for (let i = 0; i < 8; i++) {
    const name = str(form, `name${i}`);
    const value = str(form, `value${i}`);
    if (!name || !value) continue;
    const low = str(form, `low${i}`);
    const high = str(form, `high${i}`);
    observations.push({
      code: str(form, `code${i}`) || name,
      name,
      value,
      unit: str(form, `unit${i}`) || undefined,
      referenceLow: low ? Number(low) : undefined,
      referenceHigh: high ? Number(high) : undefined,
    });
  }
  if (!observations.length) return { ok: false, message: 'Add at least one test value.' };
  try {
    await staffApi('/staff/reports', {
      method: 'POST',
      body: { patientId: str(form, 'patientId'), title: str(form, 'title'), category: 'LAB', orderedBy: str(form, 'orderedBy') || undefined, observations },
    });
  } catch (e) {
    return fail(e);
  }
  revalidatePath('/results');
  redirect('/results');
}

export async function generateSlots(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const r = await staffApi<{ created: number }>(`/staff/practitioners/${id}/slots`, {
      method: 'POST',
      body: {
        from: str(form, 'from'),
        to: str(form, 'to'),
        startTime: str(form, 'startTime'),
        endTime: str(form, 'endTime'),
        weekdays: form.getAll('weekdays').map(Number),
      },
    });
    return { ok: true, message: `${r.created} new slots created.` };
  } catch (e) {
    return fail(e);
  }
}

export async function decideRefill(id: string, decision: 'approve' | 'reject'): Promise<ActionState> {
  try {
    await staffApi(`/staff/refills/${id}/${decision}`, { method: 'POST' });
    revalidatePath('/refills');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

interface ImportResult {
  patients: number;
  reports: number;
  medicines: number;
  skipped: number;
  errors: string[];
}
const importMessage = (r: ImportResult): ActionState => ({
  ok: r.errors.length === 0,
  message: `Imported ${r.patients} new patients, ${r.reports} reports, ${r.medicines} medicines. Skipped ${r.skipped}.${r.errors.length ? ` Notes: ${r.errors.slice(0, 5).join(' | ')}` : ''}`,
});

export async function importFhir(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const file = form.get('file');
    const raw = file instanceof File && file.size > 0 ? await file.text() : str(form, 'json');
    let bundle: unknown;
    try {
      bundle = JSON.parse(raw);
    } catch {
      return { ok: false, message: 'That is not valid JSON.' };
    }
    const r = await staffApi<ImportResult>('/staff/integrations/fhir', { method: 'POST', body: { source: str(form, 'source'), bundle } });
    revalidatePath('/emr');
    return importMessage(r);
  } catch (e) {
    return fail(e);
  }
}

export async function importHl7(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const r = await staffApi<ImportResult>(`/staff/integrations/hl7?source=${encodeURIComponent(str(form, 'source'))}`, { method: 'POST', text: String(form.get('hl7') ?? '') });
    revalidatePath('/emr');
    return importMessage(r);
  } catch (e) {
    return fail(e);
  }
}

export async function pullFromEmr(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const r = await staffApi<ImportResult>(`/staff/integrations/connections/${encodeURIComponent(str(form, 'connection'))}/pull`, {
      method: 'POST',
      body: { identifier: str(form, 'identifier') },
    });
    revalidatePath('/emr');
    return importMessage(r);
  } catch (e) {
    return fail(e);
  }
}
