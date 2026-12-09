import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { markDoseSchema, type DoseDto, type MarkDoseInput, type PrescriptionDto } from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MedicinesService } from './medicines.service.js';

@Controller('patients/:patientId')
@UseGuards(AuthGuard)
export class MedicinesController {
  constructor(private readonly medicines: MedicinesService) {}

  @Get('prescriptions')
  list(@CurrentUser() user: AuthUser, @Param('patientId', new ParseUUIDPipe()) patientId: string): Promise<PrescriptionDto[]> {
    return this.medicines.prescriptions(user.accountId, patientId);
  }

  @Post('prescriptions/:id/refill')
  @HttpCode(204)
  refill(
    @CurrentUser() user: AuthUser,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.medicines.requestRefill(user.accountId, patientId, id);
  }

  @Get('doses/today')
  doses(@CurrentUser() user: AuthUser, @Param('patientId', new ParseUUIDPipe()) patientId: string): Promise<DoseDto[]> {
    return this.medicines.doses(user.accountId, patientId);
  }

  @Post('doses')
  @HttpCode(204)
  mark(
    @CurrentUser() user: AuthUser,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Body(new ZodPipe(markDoseSchema)) body: MarkDoseInput,
  ): Promise<void> {
    return this.medicines.markDose(user.accountId, patientId, body);
  }
}
