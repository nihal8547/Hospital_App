'use server';

import type { AppointmentAction, CreateReportInput } from '@hospital/shared';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ApiError, TOKEN_COOKIE, publicLogin, staffApi } from '@/lib/api';

export interface ActionState {
  ok?: boolean;
  message?: string;
  /** A key or secret shown once, right after it is made. */
  secret?: string;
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

// ---- Integrations (admin) ----

function connectionBody(form: FormData) {
  return {
    slug: str(form, 'slug'),
    name: str(form, 'name'),
    baseUrl: str(form, 'baseUrl'),
    authType: str(form, 'authType') || 'NONE',
    authHeader: str(form, 'authHeader'),
    authUser: str(form, 'authUser'),
    authSecret: String(form.get('authSecret') ?? ''),
    tokenUrl: str(form, 'tokenUrl'),
    scope: str(form, 'scope'),
    syncSchedule: str(form, 'syncSchedule') || 'MANUAL',
    inboundEnabled: form.get('inboundEnabled') === 'on',
    active: form.get('active') !== null ? form.get('active') === 'on' : true,
  };
}

export async function saveConnection(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    if (id) {
      await staffApi(`/staff/integrations/connections/${id}`, { method: 'PUT', body: connectionBody(form) });
      revalidatePath('/integrations');
      return { ok: true, message: 'Saved.' };
    }
    const r = await staffApi<{ webhookSecret: string | null }>('/staff/integrations/connections', { method: 'POST', body: connectionBody(form) });
    revalidatePath('/integrations');
    return r.webhookSecret
      ? { ok: true, message: 'Saved. Give this signing secret to the other system now; it is not shown again.', secret: r.webhookSecret }
      : { ok: true, message: 'Saved.' };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteConnection(id: string): Promise<ActionState> {
  try {
    await staffApi(`/staff/integrations/connections/${id}`, { method: 'DELETE' });
  } catch (e) {
    return fail(e);
  }
  revalidatePath('/integrations');
  redirect('/integrations');
}

export async function testConnection(id: string): Promise<ActionState> {
  try {
    const r = await staffApi<{ ok: boolean; message: string }>(`/staff/integrations/connections/${id}/test`, { method: 'POST' });
    return { ok: r.ok, message: r.message };
  } catch (e) {
    return fail(e);
  }
}

export async function syncConnection(id: string): Promise<ActionState> {
  try {
    const r = await staffApi<ImportResult & { busy?: boolean }>(`/staff/integrations/connections/${id}/sync`, { method: 'POST' });
    revalidatePath('/integrations');
    return r.busy ? { ok: false, message: 'A sync is already running.' } : importMessage(r);
  } catch (e) {
    return fail(e);
  }
}

export async function rotateWebhookSecret(id: string): Promise<ActionState> {
  try {
    const r = await staffApi<{ secret: string }>(`/staff/integrations/connections/${id}/webhook-secret`, { method: 'POST' });
    revalidatePath('/integrations');
    return { ok: true, message: 'New signing secret. The old one no longer works.', secret: r.secret };
  } catch (e) {
    return fail(e);
  }
}

export async function createApiClient(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const r = await staffApi<{ secret: string }>('/staff/integrations/api-clients', { method: 'POST', body: { name: str(form, 'name'), scopes: form.getAll('scopes').map(String) } });
    revalidatePath('/integrations');
    return { ok: true, message: 'API key made. Copy it now; it is not shown again.', secret: r.secret };
  } catch (e) {
    return fail(e);
  }
}

export async function revokeApiClient(id: string): Promise<ActionState> {
  try {
    await staffApi(`/staff/integrations/api-clients/${id}/revoke`, { method: 'POST' });
    revalidatePath('/integrations');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function createWebhook(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const r = await staffApi<{ secret: string }>('/staff/integrations/webhooks', { method: 'POST', body: { name: str(form, 'name'), url: str(form, 'url'), events: form.getAll('events').map(String) } });
    revalidatePath('/integrations');
    return { ok: true, message: 'Webhook added. Give this signing secret to the receiver now; it is not shown again.', secret: r.secret };
  } catch (e) {
    return fail(e);
  }
}

export async function testWebhook(id: string): Promise<ActionState> {
  try {
    const r = await staffApi<{ delivered: boolean }>(`/staff/integrations/webhooks/${id}/test`, { method: 'POST' });
    revalidatePath('/integrations');
    return r.delivered ? { ok: true, message: 'Delivered.' } : { ok: false, message: 'Not delivered; see the log.' };
  } catch (e) {
    return fail(e);
  }
}

export async function setWebhookActive(id: string, active: boolean): Promise<ActionState> {
  try {
    await staffApi(`/staff/integrations/webhooks/${id}/active`, { method: 'PUT', body: { active } });
    revalidatePath('/integrations');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteWebhook(id: string): Promise<ActionState> {
  try {
    await staffApi(`/staff/integrations/webhooks/${id}`, { method: 'DELETE' });
    revalidatePath('/integrations');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
