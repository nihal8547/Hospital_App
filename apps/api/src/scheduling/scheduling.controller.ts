import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import {
  confirmAppointmentSchema,
  holdSlotSchema,
  practitionerQuerySchema,
  slotQuerySchema,
  type AppointmentDto,
  type ConfirmAppointmentInput,
  type HoldSlotInput,
  type PractitionerDto,
  type PractitionerQuery,
  type SlotDto,
} from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SchedulingService } from './scheduling.service.js';

@Controller()
@UseGuards(AuthGuard)
export class SchedulingController {
  constructor(private readonly scheduling: SchedulingService) {}

  @Get('practitioners')
  practitioners(@Query(new ZodPipe(practitionerQuerySchema)) query: PractitionerQuery): Promise<PractitionerDto[]> {
    return this.scheduling.listPractitioners(query);
  }

  @Get('practitioners/:id/slots')
  slots(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodPipe(slotQuerySchema)) query: { date: string },
  ): Promise<SlotDto[]> {
    return this.scheduling.freeSlots(id, query.date);
  }

  @Post('appointments/hold')
  hold(@CurrentUser() user: AuthUser, @Body(new ZodPipe(holdSlotSchema)) body: HoldSlotInput): Promise<AppointmentDto> {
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

  @Get('appointments')
  list(@CurrentUser() user: AuthUser): Promise<AppointmentDto[]> {
    return this.scheduling.listForAccount(user.accountId);
  }
}
