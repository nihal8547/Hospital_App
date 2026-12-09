import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { createPatientSchema, type CreatePatientInput, type PatientDto } from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PatientsService } from './patients.service.js';

@Controller('me/patients')
@UseGuards(AuthGuard)
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<PatientDto[]> {
    return this.patients.listForAccount(user.accountId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createPatientSchema)) body: CreatePatientInput,
  ): Promise<PatientDto> {
    return this.patients.create(user.accountId, body);
  }
}
