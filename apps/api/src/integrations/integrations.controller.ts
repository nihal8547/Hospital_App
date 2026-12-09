import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CurrentStaff, Roles, StaffGuard, type StaffUserCtx } from '../staff/staff.guard.js';
import { EmrConnections } from './emr-connections.js';
import { mapFhirBundle, type FhirBundle } from './fhir-mapper.js';
import { parseHl7 } from './hl7.js';
import { ImportService } from './import.service.js';

const sourceSchema = z.string().regex(/^[A-Za-z0-9_-]{2,32}$/, 'source: 2-32 letters, digits, - or _');
const fhirBody = z.object({ source: sourceSchema, bundle: z.object({ resourceType: z.literal('Bundle') }).passthrough() });
const hl7Query = z.object({ source: sourceSchema });
const hl7Body = z.string().min(8).max(2_000_000);
const pullBody = z.object({ identifier: z.string().regex(/^[A-Za-z0-9|:._/-]{3,80}$/) });

/** Admin side: bring data in from other EMR / HIS / LIS systems. */
@Controller('staff/integrations')
@UseGuards(StaffGuard)
@Roles('ADMIN')
export class IntegrationsController {
  constructor(
    private readonly imports: ImportService,
    private readonly connections: EmrConnections,
    private readonly prisma: PrismaService,
  ) {}

  @Post('fhir')
  fhir(@CurrentStaff() s: StaffUserCtx, @Body(new ZodPipe(fhirBody)) body: z.infer<typeof fhirBody>) {
    return this.imports.run(mapFhirBundle(body.bundle as unknown as FhirBundle, body.source), body.source, 'FHIR', s);
  }

  /** Raw HL7 v2 ORU^R01, as Content-Type text/plain. Lab systems can post here directly. */
  @Post('hl7')
  @Roles('LAB')
  hl7(@CurrentStaff() s: StaffUserCtx, @Query(new ZodPipe(hl7Query)) q: z.infer<typeof hl7Query>, @Body(new ZodPipe(hl7Body)) raw: string) {
    return this.imports.run(parseHl7(raw, q.source), q.source, 'HL7', s);
  }

  @Get('connections')
  list() {
    return this.connections.all();
  }

  @Post('connections/:id/pull')
  async pull(@CurrentStaff() s: StaffUserCtx, @Param('id') id: string, @Body(new ZodPipe(pullBody)) body: z.infer<typeof pullBody>) {
    const bundle = await this.connections.pullPatient(id, body.identifier);
    return this.imports.run(mapFhirBundle(bundle, id), id, 'FHIR', s);
  }

  @Get('imports')
  async history() {
    const rows = await this.prisma.emrImport.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }
}
