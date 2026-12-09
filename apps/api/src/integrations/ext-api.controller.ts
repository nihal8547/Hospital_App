import { BadRequestException, Controller, Get, Header, NotFoundException, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ApiKeyGuard, CurrentClient, Scope, type ApiClientCtx } from './api-clients.js';
import { appointmentResource, bundle, medicationRequestResource, patientResource, reportResources } from './fhir-export.js';

/** Only released, valid results ever leave through this API. */
const VISIBLE_REPORT = { releasedAt: { not: null }, status: { not: 'ENTERED_IN_ERROR' as const } };

/**
 * Read API for outside systems (other EMRs, insurers, labs), FHIR R4 JSON.
 * Needs an API key made by an admin; each route needs a scope; every read is audited
 * with the client as the actor.
 */
@Controller('ext/v1')
@UseGuards(ApiKeyGuard)
@Throttle({ default: { limit: 300, ttl: 60_000 } })
export class ExtApiController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private log(client: ApiClientCtx, entity: string, entityId: string | null) {
    return this.audit.record({ actorId: client.id, action: 'ext.read', entity, entityId });
  }

  @Get('metadata')
  @Header('Content-Type', 'application/fhir+json')
  metadata() {
    return {
      resourceType: 'CapabilityStatement',
      status: 'active',
      kind: 'instance',
      fhirVersion: '4.0.1',
      format: ['json'],
      rest: [
        {
          mode: 'server',
          resource: [
            { type: 'Patient', interaction: [{ code: 'read' }, { code: 'search-type' }], searchParam: [{ name: 'identifier', type: 'token' }] },
            { type: 'DiagnosticReport', interaction: [{ code: 'read' }] },
            { type: 'Appointment', interaction: [{ code: 'read' }] },
          ],
          operation: [{ name: 'everything', definition: 'http://hl7.org/fhir/OperationDefinition/Patient-everything' }],
        },
      ],
    };
  }

  /** Patient?identifier=<QID or MRN> (system|value also accepted). */
  @Get('Patient')
  @Scope('patients.read')
  @Header('Content-Type', 'application/fhir+json')
  async searchPatient(@CurrentClient() client: ApiClientCtx, @Query('identifier') identifier?: string) {
    const value = identifier?.split('|').pop()?.trim();
    if (!value || !/^[A-Za-z0-9._-]{3,40}$/.test(value)) throw new BadRequestException('Search by identifier (QID or MRN).');
    const rows = await this.prisma.patient.findMany({ where: { OR: [{ qid: value }, { mrn: value }] }, take: 2 });
    await this.log(client, 'Patient', rows[0]?.id ?? null);
    return bundle('searchset', rows.map(patientResource));
  }

  @Get('Patient/:id')
  @Scope('patients.read')
  @Header('Content-Type', 'application/fhir+json')
  async readPatient(@CurrentClient() client: ApiClientCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    const p = await this.prisma.patient.findUnique({ where: { id } });
    if (!p) throw new NotFoundException();
    await this.log(client, 'Patient', id);
    return patientResource(p);
  }

  /** Patient/{id}/$everything: what this key's scopes allow. */
  @Get('Patient/:id/\\$everything')
  @Scope('patients.read')
  @Header('Content-Type', 'application/fhir+json')
  async everything(@CurrentClient() client: ApiClientCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    const p = await this.prisma.patient.findUnique({ where: { id } });
    if (!p) throw new NotFoundException();
    const has = (s: string) => client.scopes.includes(s);
    const [reports, rxs, appts] = await Promise.all([
      has('results.read') ? this.prisma.diagnosticReport.findMany({ where: { patientId: id, ...VISIBLE_REPORT }, include: { observations: true }, orderBy: { issuedAt: 'desc' }, take: 200 }) : [],
      has('medicines.read') ? this.prisma.prescription.findMany({ where: { patientId: id }, orderBy: { prescribedAt: 'desc' }, take: 200 }) : [],
      has('appointments.read')
        ? this.prisma.appointment.findMany({ where: { patientId: id, status: { not: 'HELD' } }, include: { slot: { include: { practitioner: true, branch: true } } }, orderBy: { createdAt: 'desc' }, take: 200 })
        : [],
    ]);
    await this.log(client, 'Patient.$everything', id);
    return bundle('collection', [patientResource(p), ...reports.flatMap(reportResources), ...rxs.map(medicationRequestResource), ...appts.map(appointmentResource)]);
  }

  @Get('DiagnosticReport/:id')
  @Scope('results.read')
  @Header('Content-Type', 'application/fhir+json')
  async readReport(@CurrentClient() client: ApiClientCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    const r = await this.prisma.diagnosticReport.findFirst({ where: { id, ...VISIBLE_REPORT }, include: { observations: true } });
    if (!r) throw new NotFoundException();
    await this.log(client, 'DiagnosticReport', id);
    return bundle('collection', reportResources(r));
  }

  @Get('Appointment/:id')
  @Scope('appointments.read')
  @Header('Content-Type', 'application/fhir+json')
  async readAppointment(@CurrentClient() client: ApiClientCtx, @Param('id', new ParseUUIDPipe()) id: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, status: { not: 'HELD' } }, include: { slot: { include: { practitioner: true, branch: true } } } });
    if (!a) throw new NotFoundException();
    await this.log(client, 'Appointment', id);
    return appointmentResource(a);
  }
}
