import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Secrets for other systems (API keys, passwords, webhook secrets) are stored
 * encrypted with AES-256-GCM. The key lives only in INTEGRATION_ENCRYPTION_KEY
 * (32 bytes, base64 or hex), never in the database.
 */
function key(): Buffer {
  const raw = process.env['INTEGRATION_ENCRYPTION_KEY'] ?? '';
  const k = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('INTEGRATION_ENCRYPTION_KEY must be 32 bytes (openssl rand -base64 32)');
  return k;
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}

export function decrypt(stored: string): string {
  const [v, iv, tag, data] = stored.split('.');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unknown secret format');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}

export const newSecret = (prefix: string) => `${prefix}_${randomBytes(24).toString('base64url')}`;
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Signature both ways: HMAC-SHA256 over "<timestamp>.<raw body>", sent as "sha256=<hex>". */
export function sign(secret: string, timestamp: string, body: string | Buffer): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')}`;
}

export const MAX_SKEW_SECONDS = 300;

export function verifySignature(secret: string, timestamp: string | undefined, body: Buffer, header: string | undefined, now = Date.now()): boolean {
  if (!timestamp || !header || !/^\d{9,11}$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const expected = Buffer.from(sign(secret, timestamp, body));
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
