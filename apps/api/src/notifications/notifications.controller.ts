import { Body, Controller, DefaultValuePipe, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  inboundWhatsappSchema,
  notificationResultSchema,
  whatsappPreferenceSchema,
  type ClaimedNotificationDto,
  type InboundWhatsappInput,
  type NotificationResultInput,
  type WhatsappPreferenceDto,
  type WhatsappPreferenceInput,
} from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { IntegrationKeyGuard } from './integration-key.guard.js';
import { NotificationsService } from './notifications.service.js';

/** Patient app: WhatsApp consent toggle in Settings. */
@Controller('me/whatsapp')
@UseGuards(AuthGuard)
export class WhatsappPreferenceController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser): Promise<WhatsappPreferenceDto> {
    return this.notifications.getPreference(user.accountId);
  }

  @Put()
  set(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(whatsappPreferenceSchema)) body: WhatsappPreferenceInput,
  ): Promise<WhatsappPreferenceDto> {
    return this.notifications.setPreference(user.accountId, body.enabled);
  }
}

/** Called only by n8n, with the X-Integration-Key header. */
@Controller('internal/whatsapp')
@UseGuards(IntegrationKeyGuard)
@SkipThrottle()
export class WhatsappIntegrationController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post('claim')
  @HttpCode(200)
  async claim(@Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number): Promise<{ messages: ClaimedNotificationDto[] }> {
    return { messages: await this.notifications.claim(Math.min(Math.max(limit, 1), 50)) };
  }

  @Post('messages/:id/result')
  @HttpCode(200)
  result(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(notificationResultSchema)) body: NotificationResultInput,
  ): Promise<{ status: string }> {
    return this.notifications.recordResult(id, body);
  }

  @Post('inbound')
  @HttpCode(200)
  inbound(@Body(new ZodPipe(inboundWhatsappSchema)) body: InboundWhatsappInput) {
    return this.notifications.handleInbound(body.from, body.text);
  }
}
