import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { PatientsService } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('patients/:patientId/prescriptions')
@UseGuards(AuthGuard)
export class PrescriptionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Param('patientId', new ParseUUIDPipe()) patientId: string) {
    await this.patients.assertAccess(user.accountId, patientId);
    const rows = await this.prisma.prescription.findMany({
      where: { patientId },
      orderBy: { prescribedAt: 'desc' },
      take: 200,
    });
    await this.audit.record({ actorId: user.accountId, action: 'list', entity: 'Prescription', entityId: patientId });
    const now = new Date();
    return rows.map((p) => ({
      id: p.id,
      drugName: p.drugName,
      dose: p.dose,
      frequency: p.frequency,
      durationDays: p.durationDays,
      instructions: p.instructions,
      prescribedBy: p.prescribedBy,
      prescribedAt: p.prescribedAt.toISOString(),
      active: p.endsAt === null || p.endsAt > now,
    }));
  }
}
