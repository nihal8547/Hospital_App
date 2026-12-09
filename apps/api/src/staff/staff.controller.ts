import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import {
  appointmentActionSchema,
  createReportSchema,
  generateSlotsSchema,
  releaseReportSchema,
  slotQuerySchema,
  type AppointmentAction,
  type CreateReportInput,
  type GenerateSlotsInput,
  type ReleaseReportInput,
} from '@hospital/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentStaff, Roles, StaffGuard, type StaffUserCtx } from './staff.guard.js';
import { StaffService } from './staff.service.js';

const apptQuery = slotQuerySchema.extend({ practitionerId: z.uuid().optional() });
const reportQuery = z.object({ status: z.enum(['pending', 'released']).default('pending') });
const patientQuery = z.object({ q: z.string().max(80).default('') });

@Controller('staff')
@UseGuards(StaffGuard)
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('appointments')
  appointments(@CurrentStaff() s: StaffUserCtx, @Query(new ZodPipe(apptQuery)) q: z.infer<typeof apptQuery>) {
    return this.staff.appointments(s, q.date, q.practitionerId);
  }

  @Post('appointments/:id/:action')
  @HttpCode(200)
  @Roles('FRONT_DESK', 'NURSE', 'DOCTOR')
  action(
    @CurrentStaff() s: StaffUserCtx,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('action', new ZodPipe(appointmentActionSchema)) action: AppointmentAction,
  ) {
    return this.staff.appointmentAction(s, id, action);
  }

  @Get('reports')
  @Roles('DOCTOR', 'LAB', 'NURSE')
  reports(@CurrentStaff() s: StaffUserCtx, @Query(new ZodPipe(reportQuery)) q: z.infer<typeof reportQuery>) {
    return this.staff.reports(s, q.status);
  }

  @Post('reports')
  @Roles('LAB', 'DOCTOR')
  createReport(@CurrentStaff() s: StaffUserCtx, @Body(new ZodPipe(createReportSchema)) body: CreateReportInput) {
    return this.staff.createReport(s, body);
  }

  @Post('reports/:id/release')
  @HttpCode(200)
  @Roles('DOCTOR')
  release(
    @CurrentStaff() s: StaffUserCtx,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(releaseReportSchema)) body: ReleaseReportInput,
  ) {
    return this.staff.releaseReport(s, id, body.doctorNote);
  }

  @Get('patients')
  patients(@CurrentStaff() s: StaffUserCtx, @Query(new ZodPipe(patientQuery)) q: z.infer<typeof patientQuery>) {
    return this.staff.searchPatients(s, q.q);
  }

  @Get('practitioners')
  practitioners() {
    return this.staff.practitioners();
  }

  @Post('practitioners/:id/slots')
  @Roles('FRONT_DESK')
  generateSlots(
    @CurrentStaff() s: StaffUserCtx,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(generateSlotsSchema)) body: GenerateSlotsInput,
  ) {
    return this.staff.generateSlots(s, id, body);
  }

  @Get('refills')
  @Roles('DOCTOR')
  refills(@CurrentStaff() s: StaffUserCtx) {
    return this.staff.refills(s);
  }

  @Post('refills/:id/:decision')
  @HttpCode(204)
  @Roles('DOCTOR')
  decide(
    @CurrentStaff() s: StaffUserCtx,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('decision', new ZodPipe(z.enum(['approve', 'reject']))) decision: 'approve' | 'reject',
  ): Promise<void> {
    return this.staff.decideRefill(s, id, decision === 'approve');
  }
}
