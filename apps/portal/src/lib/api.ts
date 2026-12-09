import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';
export const TOKEN_COOKIE = 'staff_token';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * All API calls happen on the server. The staff token lives in an httpOnly cookie,
 * so the browser never sees it and no patient data is fetched from client code.
 */
export async function staffApi<T>(path: string, init: { method?: string; body?: unknown; text?: string; contentType?: string } = {}): Promise<T> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) redirect('/login');
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(init.text !== undefined ? { 'Content-Type': init.contentType ?? 'text/plain' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : init.text,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new ApiError(0, 'The API is not reachable.');
  }
  if (res.status === 401) redirect('/login?expired=1');
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const msg = typeof data?.message === 'string' ? data.message : Array.isArray(data?.message) ? data.message.join(', ') : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function publicLogin(email: string, password: string): Promise<{ accessToken: string; expiresIn: number }> {
  const res = await fetch(`${API_URL}/staff/auth/login`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 429) throw new ApiError(429, 'Too many attempts. Wait a minute and try again.');
  if (!res.ok) throw new ApiError(res.status, 'Email or password is wrong.');
  return (await res.json()) as { accessToken: string; expiresIn: number };
}

export function qatarToday(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', ...o });
export const fmtTime = (iso: string) => fmt({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const fmtDate = (iso: string) => fmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
export const fmtDateTime = (iso: string) => fmt({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
