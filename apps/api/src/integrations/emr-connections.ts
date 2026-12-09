import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { FhirBundle } from './fhir-mapper.js';

/**
 * EMR systems we may pull from. They are configured by the operator in EMR_CONNECTIONS
 * (JSON), never by a request, so a staff user cannot make the API call arbitrary URLs.
 * Tokens are read from the env var named in tokenEnv and are never returned by the API.
 */
const connectionSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,32}$/),
  name: z.string().min(1).max(80),
  baseUrl: z.url(),
  tokenEnv: z.string().regex(/^[A-Z0-9_]+$/).optional(),
});
export type EmrConnection = z.infer<typeof connectionSchema>;
export interface EmrConnectionDto {
  id: string;
  name: string;
  host: string;
}

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 10 * 1024 * 1024;

@Injectable()
export class EmrConnections {
  private readonly logger = new Logger(EmrConnections.name);
  private readonly list: EmrConnection[];

  constructor() {
    this.list = EmrConnections.parse(process.env.EMR_CONNECTIONS, process.env.NODE_ENV === 'production');
  }

  static parse(raw: string | undefined, production: boolean): EmrConnection[] {
    if (!raw) return [];
    const parsed = z.array(connectionSchema).parse(JSON.parse(raw));
    for (const c of parsed) {
      const u = new URL(c.baseUrl);
      const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      if (u.protocol !== 'https:' && !(local && !production)) throw new Error(`EMR connection ${c.id} must use https`);
    }
    return parsed;
  }

  all(): EmrConnectionDto[] {
    return this.list.map((c) => ({ id: c.id, name: c.name, host: new URL(c.baseUrl).host }));
  }

  get(id: string): EmrConnection {
    const c = this.list.find((x) => x.id === id);
    if (!c) throw new NotFoundException('No such EMR connection.');
    return c;
  }

  private async fetchJson(c: EmrConnection, path: string): Promise<unknown> {
    const url = new URL(path, c.baseUrl.endsWith('/') ? c.baseUrl : `${c.baseUrl}/`);
    // Only follow paths under the configured base URL.
    if (url.origin !== new URL(c.baseUrl).origin) throw new BadRequestException('Bad path.');
    const token = c.tokenEnv ? process.env[c.tokenEnv] : undefined;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: 'application/fhir+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(`EMR ${c.id} unreachable: ${(err as Error).name}`);
      throw new BadGatewayException('The EMR did not answer.');
    }
    if (!res.ok) throw new BadGatewayException(`The EMR answered ${res.status}.`);
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_BYTES) throw new BadGatewayException('The EMR answer is too large.');
    const body = await res.text();
    if (body.length > MAX_BYTES) throw new BadGatewayException('The EMR answer is too large.');
    try {
      return JSON.parse(body);
    } catch {
      throw new BadGatewayException('The EMR did not return JSON.');
    }
  }

  /** Finds one patient by identifier (QID or MRN) and returns their record as one Bundle. */
  async pullPatient(id: string, identifier: string): Promise<FhirBundle> {
    const c = this.get(id);
    const search = (await this.fetchJson(c, `Patient?identifier=${encodeURIComponent(identifier)}`)) as FhirBundle;
    const patients = (search.entry ?? []).map((e) => e.resource).filter((r) => r?.resourceType === 'Patient');
    if (patients.length === 0) throw new NotFoundException('The EMR has no patient with that identifier.');
    if (patients.length > 1) throw new BadRequestException('The EMR has more than one patient with that identifier.');
    const pid = encodeURIComponent(String(patients[0]!.id));
    const entries = [{ resource: patients[0] }];
    for (const q of [`DiagnosticReport?subject=Patient/${pid}&_count=100`, `Observation?subject=Patient/${pid}&_count=500`, `MedicationRequest?subject=Patient/${pid}&_count=100`]) {
      const b = (await this.fetchJson(c, q)) as FhirBundle;
      entries.push(...(b.entry ?? []).filter((e) => e.resource).map((e) => ({ resource: e.resource })));
    }
    return { resourceType: 'Bundle', entry: entries } as FhirBundle;
  }
}
