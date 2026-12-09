import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { emrConnectionSchema, type EmrConnectionDto, type OneTimeSecretDto } from '@hospital/shared';
import type { z } from 'zod';
import type { EmrConnection } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decrypt, encrypt, newSecret } from './crypto.js';
import type { FhirBundle } from './fhir-mapper.js';
import { assertSafeUrl } from './url-guard.js';

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 20;

type ConnectionInput = z.infer<typeof emrConnectionSchema>;

export function toConnectionDto(c: EmrConnection): EmrConnectionDto {
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    baseUrl: c.baseUrl,
    authType: c.authType,
    authHeader: c.authHeader,
    authUser: c.authUser,
    hasSecret: Boolean(c.authSecretEnc),
    tokenUrl: c.tokenUrl,
    scope: c.scope,
    syncSchedule: c.syncSchedule,
    lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
    lastSyncStatus: c.lastSyncStatus,
    inboundEnabled: c.inboundEnabled,
    hasWebhookSecret: Boolean(c.webhookSecretEnc),
    webhookPath: `/webhooks/emr/${c.slug}`,
    active: c.active,
  };
}

/**
 * Other EMR systems, saved by an admin. Talks FHIR R4 over https with the saved auth.
 * Secrets are decrypted only in memory, only to make a call.
 */
@Injectable()
export class EmrConnections {
  private readonly logger = new Logger(EmrConnections.name);
  /** OAuth2 access tokens, cached in memory until shortly before they expire. */
  private readonly tokens = new Map<string, { token: string; until: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<EmrConnectionDto[]> {
    return (await this.prisma.emrConnection.findMany({ orderBy: { name: 'asc' } })).map(toConnectionDto);
  }

  async get(id: string): Promise<EmrConnection> {
    const c = await this.prisma.emrConnection.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('No such EMR connection.');
    return c;
  }

  private async validate(input: ConnectionInput, existing?: EmrConnection) {
    if (input.baseUrl) await assertSafeUrl(input.baseUrl);
    if (input.tokenUrl) await assertSafeUrl(input.tokenUrl);
    const hasSecret = Boolean(input.authSecret ?? existing?.authSecretEnc);
    if (input.authType !== 'NONE' && !hasSecret) throw new BadRequestException('This sign-in type needs a secret (token, key or password).');
    if (input.authType === 'API_KEY' && !input.authHeader) throw new BadRequestException('API key sign-in needs the header name, e.g. X-API-Key.');
    if (input.authType === 'BASIC' && !input.authUser) throw new BadRequestException('Basic sign-in needs a username.');
    if (input.authType === 'OAUTH2_CLIENT_CREDENTIALS' && (!input.authUser || !input.tokenUrl)) throw new BadRequestException('OAuth2 needs a client id and a token URL.');
    if (input.syncSchedule !== 'MANUAL' && !input.baseUrl) throw new BadRequestException('Scheduled sync needs the FHIR base URL.');
  }

  private data(input: ConnectionInput) {
    return {
      slug: input.slug,
      name: input.name,
      baseUrl: input.baseUrl ?? null,
      authType: input.authType,
      authHeader: input.authHeader ?? null,
      authUser: input.authUser ?? null,
      tokenUrl: input.tokenUrl ?? null,
      scope: input.scope ?? null,
      syncSchedule: input.syncSchedule,
      inboundEnabled: input.inboundEnabled,
      active: input.active,
      ...(input.authSecret ? { authSecretEnc: encrypt(input.authSecret) } : {}),
    };
  }

  /** Creates a connection. When inbound webhooks are on, returns the signing secret once. */
  async create(input: ConnectionInput): Promise<{ connection: EmrConnectionDto; webhookSecret: string | null }> {
    await this.validate(input);
    if (await this.prisma.emrConnection.findUnique({ where: { slug: input.slug } })) throw new ConflictException('That short name is taken.');
    const webhookSecret = input.inboundEnabled ? newSecret('whsec') : null;
    const c = await this.prisma.emrConnection.create({
      data: { ...this.data(input), ...(webhookSecret ? { webhookSecretEnc: encrypt(webhookSecret) } : {}) },
    });
    return { connection: toConnectionDto(c), webhookSecret };
  }

  async update(id: string, input: ConnectionInput): Promise<EmrConnectionDto> {
    const existing = await this.get(id);
    await this.validate(input, existing);
    if (input.slug !== existing.slug && (await this.prisma.emrConnection.findUnique({ where: { slug: input.slug } }))) {
      throw new ConflictException('That short name is taken.');
    }
    this.tokens.delete(id);
    const c = await this.prisma.emrConnection.update({ where: { id }, data: this.data(input) });
    return toConnectionDto(c);
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    this.tokens.delete(id);
    await this.prisma.emrConnection.delete({ where: { id } });
  }

  async rotateWebhookSecret(id: string): Promise<OneTimeSecretDto> {
    await this.get(id);
    const secret = newSecret('whsec');
    await this.prisma.emrConnection.update({ where: { id }, data: { webhookSecretEnc: encrypt(secret), inboundEnabled: true } });
    return { id, secret };
  }

  private async authHeaders(c: EmrConnection): Promise<Record<string, string>> {
    const secret = c.authSecretEnc ? decrypt(c.authSecretEnc) : '';
    switch (c.authType) {
      case 'BEARER':
        return { Authorization: `Bearer ${secret}` };
      case 'API_KEY':
        return { [c.authHeader ?? 'X-API-Key']: secret };
      case 'BASIC':
        return { Authorization: `Basic ${Buffer.from(`${c.authUser ?? ''}:${secret}`).toString('base64')}` };
      case 'OAUTH2_CLIENT_CREDENTIALS':
        return { Authorization: `Bearer ${await this.oauthToken(c, secret)}` };
      default:
        return {};
    }
  }

  private async oauthToken(c: EmrConnection, clientSecret: string): Promise<string> {
    const cached = this.tokens.get(c.id);
    if (cached && cached.until > Date.now()) return cached.token;
    const url = await assertSafeUrl(c.tokenUrl ?? '');
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: c.authUser ?? '', client_secret: clientSecret });
    if (c.scope) body.set('scope', c.scope);
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
    } catch {
      throw new BadGatewayException('The EMR sign-in server did not answer.');
    }
    const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!res.ok || !data?.access_token) throw new BadGatewayException(`The EMR sign-in server refused (${res.status}).`);
    this.tokens.set(c.id, { token: data.access_token, until: Date.now() + Math.max(30, (data.expires_in ?? 300) - 30) * 1000 });
    return data.access_token;
  }

  /** GET a FHIR path or absolute "next" link under the connection's base URL. */
  async fetchJson(c: EmrConnection, pathOrUrl: string): Promise<unknown> {
    if (!c.baseUrl) throw new BadRequestException('This connection has no FHIR base URL.');
    const base = new URL(c.baseUrl.endsWith('/') ? c.baseUrl : `${c.baseUrl}/`);
    const url = new URL(pathOrUrl, base);
    // Only follow links on the configured server.
    if (url.origin !== base.origin) throw new BadGatewayException('The EMR returned a link to another server.');
    await assertSafeUrl(url.toString());
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: 'application/fhir+json', ...(await this.authHeaders(c)) },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      if (err instanceof BadGatewayException) throw err;
      this.logger.warn(`EMR ${c.slug} unreachable: ${(err as Error).name}`);
      throw new BadGatewayException('The EMR did not answer.');
    }
    if (res.status === 401 || res.status === 403) {
      this.tokens.delete(c.id);
      throw new BadGatewayException('The EMR refused our sign-in. Check the connection settings.');
    }
    if (!res.ok) throw new BadGatewayException(`The EMR answered ${res.status}.`);
    if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new BadGatewayException('The EMR answer is too large.');
    const body = await res.text();
    if (body.length > MAX_BYTES) throw new BadGatewayException('The EMR answer is too large.');
    try {
      return JSON.parse(body);
    } catch {
      throw new BadGatewayException('The EMR did not return JSON.');
    }
  }

  /** Follows a search through its "next" pages, up to a limit. */
  private async searchAll(c: EmrConnection, path: string): Promise<NonNullable<FhirBundle['entry']>> {
    const out: NonNullable<FhirBundle['entry']> = [];
    let next: string | undefined = path;
    for (let page = 0; next && page < MAX_PAGES; page++) {
      const b = (await this.fetchJson(c, next)) as FhirBundle & { link?: { relation?: string; url?: string }[] };
      out.push(...(b.entry ?? []).filter((e) => e.resource).map((e) => ({ resource: e.resource })));
      next = b.link?.find((l) => l.relation === 'next')?.url;
    }
    return out;
  }

  /** Checks the server answers and our sign-in works. */
  async test(id: string): Promise<{ ok: boolean; message: string }> {
    const c = await this.get(id);
    try {
      const meta = (await this.fetchJson(c, 'metadata')) as { resourceType?: string; fhirVersion?: string; software?: { name?: string } };
      if (meta.resourceType !== 'CapabilityStatement') return { ok: false, message: 'Connected, but the answer is not a FHIR CapabilityStatement.' };
      return { ok: true, message: `Connected: ${meta.software?.name ?? 'FHIR server'} (FHIR ${meta.fhirVersion ?? '?'})` };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  }

  /** One patient's record by identifier (QID or MRN), as one Bundle. */
  async pullPatient(c: EmrConnection, identifier: string): Promise<FhirBundle> {
    const search = (await this.fetchJson(c, `Patient?identifier=${encodeURIComponent(identifier)}`)) as FhirBundle;
    const patients = (search.entry ?? []).map((e) => e.resource).filter((r) => r?.resourceType === 'Patient');
    if (patients.length === 0) throw new NotFoundException('The EMR has no patient with that identifier.');
    if (patients.length > 1) throw new BadRequestException('The EMR has more than one patient with that identifier.');
    const pid = encodeURIComponent(String(patients[0]!.id));
    const entry: NonNullable<FhirBundle['entry']> = [{ resource: patients[0] }];
    for (const q of [`DiagnosticReport?subject=Patient/${pid}&_count=100`, `Observation?subject=Patient/${pid}&_count=500`, `MedicationRequest?subject=Patient/${pid}&_count=100`]) {
      entry.push(...(await this.searchAll(c, q)));
    }
    return { resourceType: 'Bundle', entry } as FhirBundle;
  }

  /** Everything new or changed since a time: patients, reports with their results, and prescriptions. */
  async changesSince(c: EmrConnection, since: Date): Promise<FhirBundle> {
    const gt = encodeURIComponent(`gt${since.toISOString()}`);
    const entry = [
      ...(await this.searchAll(c, `Patient?_lastUpdated=${gt}&_count=100`)),
      ...(await this.searchAll(c, `DiagnosticReport?_lastUpdated=${gt}&_include=DiagnosticReport:result&_include=DiagnosticReport:subject&_count=100`)),
      ...(await this.searchAll(c, `MedicationRequest?_lastUpdated=${gt}&_include=MedicationRequest:subject&_count=100`)),
    ];
    // _include can repeat a patient; keep one copy of each resource.
    const seen = new Set<string>();
    return {
      resourceType: 'Bundle',
      entry: entry.filter((e) => {
        const k = `${e.resource!.resourceType}/${e.resource!.id ?? Math.random()}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }),
    } as FhirBundle;
  }
}
