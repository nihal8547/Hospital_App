import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import type { NotificationDto } from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { InboxService } from './inbox.service.js';

@Controller('notifications')
@UseGuards(AuthGuard)
export class InboxController {
  constructor(private readonly notifications: InboxService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<NotificationDto[]> {
    return this.notifications.list(user.accountId);
  }

  @Post('read-all')
  @HttpCode(204)
  readAll(@CurrentUser() user: AuthUser): Promise<void> {
    return this.notifications.markRead(user.accountId);
  }

  @Post(':id/read')
  @HttpCode(204)
  read(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.notifications.markRead(user.accountId, id);
  }
}
