import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { apiClientSchema, emrConnectionSchema, webhookSubscriptionSchema, type ApiClientInput, type WebhookSubscriptionInput } from '@hospital/shared';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CurrentStaff, Roles, StaffGuard, type StaffUserCtx } from '../staff/staff.guard.js';
import { ApiClientsService } from './api-clients.js';
import { EmrConnections } from './emr-connections.js';
import { mapFhirBundle, type FhirBundle } from './fhir-mapper.js';
import { parseHl7 } from './hl7.js';
import { ImportService } from './import.service.js';
import { SyncService } from './sync.service.js';
import { WebhooksService } from './webhooks.service.js';

const sourceSchema = z.string().regex(/^[A-Za-z0-9_-]{2,32}$/, 'source: 2-32 letters, digits, - or _');
const fhirBody = z.object({ source: sourceSchema, bundle: z.object({ resourceType: z.literal('Bundle') }).passthrough() });
const hl7Query = z.object({ source: sourceSchema });
const hl7Body = z.string().min(8).max(2_000_000);
const pullBody = z.object({ identifier: z.string().regex(/^[A-Za-z0-9|:._/-]{3,80}$/) });
const activeBody = z.object({ active: z.boolean() });
type ConnectionBody = z.infer<typeof emrConnectionSchema>;

/** Admin side: connect other EMR / HIS / LIS systems, both directions. */
@Controller('staff/integrations')
@UseGuards(StaffGuard)
@Roles('ADMIN')
export class IntegrationsController {
  constructor(
    private readonly imports: ImportService,
    private readonly connections: EmrConnections,
    private readonly sync: SyncService,
    private readonly clients: ApiClientsService,
    private readonly webhooks: WebhooksService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private note(s: StaffUserCtx, action: string, entity: string, entityId: string | null) {
    return this.audit.record({ actorId: s.id, action, entity, entityId });
  }

  // ---- Manual import ----

  @Post('fhir')
  fhir(@CurrentStaff() s: StaffUserCtx, @Body(new ZodPipe(fhirBody)) body: z.infer<typeof fhirBody>) {
    return this.imports.run(mapFhirBundle(body.bundle as unknown as FhirBundle, body.source), body.source, 'FHIR', { staffId: s.id, trigger: 'manual' });
  }

  /** Raw HL7 v2 ORU^R01, as Content-Type text/plain. */
  @Post('hl7')
  @Roles('LAB')
  hl7(@CurrentStaff() s: StaffUserCtx, @Query(new ZodPipe(hl7Query)) q: z.infer<typeof hl7Query>, @Body(new ZodPipe(hl7Body)) raw: string) {
    return this.imports.run(parseHl7(raw, q.source), q.source, 'HL7', { staffId: s.id, trigger: 'manual' });
  }

  @Get('imports')
  async history() {
    const rows = await this.prisma.emrImport.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  // ---- Connections to other EMRs (pull + inbound webhooks) ----

  @Get('connections')
  list() {
    return this.connections.list();
  }

  @Post('connections')
  async create(@CurrentStaff() s: StaffUserCtx, @Body(new ZodPipe(emrConnectionSchema)) body: ConnectionBody) {
    const r = await this.connections.create(body);
    await this.note(s, 'create', 'EmrConnection', r.connection.id);
    return r;
  }

  @Put('connections/:id')
  async update(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(emrConnectionSchema)) body: ConnectionBody) {
    const r = await this.connections.update(id, body);
    await this.note(s, 'update', 'EmrConnection', id);
    return r;
  }

  @Delete('connections/:id')
  @HttpCode(204)
  async remove(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.connections.remove(id);
    await this.note(s, 'delete', 'EmrConnection', id);
  }

  @Post('connections/:id/test')
  @HttpCode(200)
  test(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.connections.test(id);
  }

  /** New inbound signing secret, shown once. The old one stops working at once. */
  @Post('connections/:id/webhook-secret')
  async rotate(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    const r = await this.connections.rotateWebhookSecret(id);
    await this.note(s, 'rotate-secret', 'EmrConnection', id);
    return r;
  }

  @Post('connections/:id/pull')
  async pull(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(pullBody)) body: z.infer<typeof pullBody>) {
    const c = await this.connections.get(id);
    const bundle = await this.connections.pullPatient(c, body.identifier);
    return this.imports.run(mapFhirBundle(bundle, c.slug), c.slug, 'FHIR', { staffId: s.id, trigger: 'pull', connectionId: c.id });
  }

  @Post('connections/:id/sync')
  async syncNow(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    const r = await this.sync.syncOne(id, s.id);
    return r ?? { busy: true };
  }

  // ---- Our API for other systems ----

  @Get('api-clients')
  apiClients() {
    return this.clients.list();
  }

  @Post('api-clients')
  async createClient(@CurrentStaff() s: StaffUserCtx, @Body(new ZodPipe(apiClientSchema)) body: ApiClientInput) {
    const r = await this.clients.create(body);
    await this.note(s, 'create', 'ApiClient', r.id);
    return r;
  }

  @Post('api-clients/:id/revoke')
  @HttpCode(204)
  async revoke(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.clients.revoke(id);
    await this.note(s, 'revoke', 'ApiClient', id);
  }

  // ---- Outbound webhooks ----

  @Get('webhooks')
  listWebhooks() {
    return this.webhooks.list();
  }

  @Post('webhooks')
  async createWebhook(@CurrentStaff() s: StaffUserCtx, @Body(new ZodPipe(webhookSubscriptionSchema)) body: WebhookSubscriptionInput) {
    const r = await this.webhooks.create(body);
    await this.note(s, 'create', 'WebhookSubscription', r.id);
    return r;
  }

  @Put('webhooks/:id/active')
  @HttpCode(204)
  async setActive(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(activeBody)) body: z.infer<typeof activeBody>) {
    await this.webhooks.setActive(id, body.active);
    await this.note(s, body.active ? 'enable' : 'disable', 'WebhookSubscription', id);
  }

  @Delete('webhooks/:id')
  @HttpCode(204)
  async removeWebhook(@CurrentStaff() s: StaffUserCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.webhooks.remove(id);
    await this.note(s, 'delete', 'WebhookSubscription', id);
  }

  @Post('webhooks/:id/test')
  @HttpCode(200)
  testWebhook(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.webhooks.test(id);
  }
}
