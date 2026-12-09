import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
const isPrivate = (ip: string): boolean =>
  isIP(ip) === 6 ? ip === '::1' || /^f[cd]/i.test(ip) || /^fe80/i.test(ip) || /^::ffff:/i.test(ip) && isPrivate(ip.slice(7)) : PRIVATE_V4.some((r) => r.test(ip));

/**
 * Every outgoing call (pulls, OAuth token, webhooks) goes through this check, so an
 * admin setting cannot point the API at internal services (SSRF).
 * Production: https only, and the host must resolve to public addresses.
 * Development and tests: http://localhost is allowed for mock servers.
 */
export async function assertSafeUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new BadRequestException('Not a valid URL.');
  }
  const production = process.env['NODE_ENV'] === 'production';
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.username || u.password) throw new BadRequestException('Put credentials in the auth settings, not in the URL.');
  if (!production && local) return u;
  if (u.protocol !== 'https:') throw new BadRequestException('Only https URLs are allowed.');
  const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true }).catch(() => []);
  if (addrs.length === 0) throw new BadRequestException('That host name does not resolve.');
  if (addrs.some((a) => isPrivate(a.address))) throw new BadRequestException('That address is on a private network.');
  return u;
}
