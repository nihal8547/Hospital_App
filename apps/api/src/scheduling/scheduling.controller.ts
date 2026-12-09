import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import {
  confirmAppointmentSchema,
  holdSlotSchema,
  practitionerQuerySchema,
  rescheduleSchema,
  slotQuerySchema,
  type AppointmentDto,
  type ConfirmAppointmentInput,
  type PractitionerDto,
  type PractitionerQuery,
  type RescheduleInput,
  type SlotDto,
} from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SchedulingService } from './scheduling.service.js';

type HoldBody = { slotId: string; patientId: string; visitType: 'IN_CLINIC' | 'VIDEO' };

@Controller()
@UseGuards(AuthGuard)
export class SchedulingController {
  constructor(private readonly scheduling: SchedulingService) {}

  @Get('practitioners')
  practitioners(@Query(new ZodPipe(practitionerQuerySchema)) query: PractitionerQuery): Promise<PractitionerDto[]> {
    return this.scheduling.listPractitioners(query);
  }

  @Get('practitioners/:id')
  practitioner(@Param('id', new ParseUUIDPipe()) id: string): Promise<PractitionerDto> {
    return this.scheduling.getPractitioner(id);
  }

  @Get('practitioners/:id/slots')
  slots(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodPipe(slotQuerySchema)) query: { date: string },
  ): Promise<SlotDto[]> {
    return this.scheduling.daySlots(id, query.date);
  }

  @Post('appointments/hold')
  hold(@CurrentUser() user: AuthUser, @Body(new ZodPipe(holdSlotSchema)) body: HoldBody): Promise<AppointmentDto> {
    return this.scheduling.hold(user.accountId, body);
  }

  @Post('appointments/:id/confirm')
  @HttpCode(200)
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(confirmAppointmentSchema)) body: ConfirmAppointmentInput,
  ): Promise<AppointmentDto> {
    return this.scheduling.confirm(user.accountId, id, body);
  }

  @Post('appointments/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<AppointmentDto> {
    return this.scheduling.cancel(user.accountId, id);
  }

  @Post('appointments/:id/reschedule')
  @HttpCode(200)
  reschedule(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(rescheduleSchema)) body: RescheduleInput,
  ): Promise<AppointmentDto> {
    return this.scheduling.reschedule(user.accountId, id, body.slotId);
  }

  @Get('appointments')
  list(@CurrentUser() user: AuthUser): Promise<AppointmentDto[]> {
    return this.scheduling.listForAccount(user.accountId);
  }

  @Get('appointments/:id')
  one(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<AppointmentDto> {
    return this.scheduling.getOwned(user.accountId, id);
  }
}
