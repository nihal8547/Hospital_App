import { Controller, ForbiddenException, Headers, HttpCode, NotFoundException, Param, Post, Req, UnauthorizedException, UnsupportedMediaTypeException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { decrypt, verifySignature } from './crypto.js';
import { mapFhirBundle, type FhirBundle } from './fhir-mapper.js';
import { parseHl7 } from './hl7.js';
import { ImportService } from './import.service.js';

/**
 * Other EMRs push data here. Each request must carry:
 *   X-Webhook-Timestamp: unix seconds (within 5 minutes)
 *   X-Webhook-Signature: sha256=HMAC_SHA256(secret, "<timestamp>.<raw body>")
 * Body: a FHIR R4 Bundle or single resource (application/json or application/fhir+json),
 * or HL7 v2 ORU^R01 messages (text/plain or x-application/hl7-v2+er7).
 */
@Controller('webhooks/emr')
export class InboundWebhookController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly imports: ImportService,
  ) {}

  @Post(':slug')
  @HttpCode(202)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async receive(
    @Param('slug') slug: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-webhook-timestamp') ts: string | undefined,
    @Headers('x-webhook-signature') sig: string | undefined,
  ) {
    const c = /^[a-z0-9-]{2,32}$/.test(slug) ? await this.prisma.emrConnection.findUnique({ where: { slug } }) : null;
    // Same answer for "unknown" and "inbound off", so slugs cannot be probed.
    if (!c || !c.active || !c.inboundEnabled || !c.webhookSecretEnc) throw new NotFoundException();
    const raw = req.rawBody;
    if (!raw || !verifySignature(decrypt(c.webhookSecretEnc), ts, raw, sig)) throw new UnauthorizedException('Bad or old signature.');

    const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim();
    let result;
    if (type === 'application/json' || type === 'application/fhir+json') {
      const body = req.body as { resourceType?: string };
      if (!body || typeof body !== 'object' || !body.resourceType) throw new ForbiddenException('Expected a FHIR resource.');
      const bundle = (body.resourceType === 'Bundle' ? body : { resourceType: 'Bundle', entry: [{ resource: body }] }) as FhirBundle;
      result = await this.imports.run(mapFhirBundle(bundle, c.slug), c.slug, 'FHIR', { trigger: 'webhook', connectionId: c.id });
    } else if (type === 'text/plain' || type === 'x-application/hl7-v2+er7') {
      result = await this.imports.run(parseHl7(raw.toString('utf8'), c.slug), c.slug, 'HL7', { trigger: 'webhook', connectionId: c.id });
    } else {
      throw new UnsupportedMediaTypeException('Send FHIR JSON or HL7 v2 text.');
    }
    // Counts only: never echo patient data back.
    return { importId: result.id, patients: result.patients, reports: result.reports, medicines: result.medicines, skipped: result.skipped, errors: result.errors.length };
  }
}
