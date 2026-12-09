import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { updateAccountSchema, type AccountDto, type UpdateAccountInput } from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { InboxService } from '../inbox/inbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('me')
@UseGuards(AuthGuard)
export class AccountController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
  ) {}

  private async dto(accountId: string): Promise<AccountDto> {
    const a = await this.prisma.account.findUniqueOrThrow({ where: { id: accountId } });
    return {
      id: a.id,
      phone: a.phone,
      language: a.language === 'en' ? 'en' : 'ar',
      unreadNotifications: await this.inbox.unreadCount(accountId),
    };
  }

  @Get()
  me(@CurrentUser() user: AuthUser): Promise<AccountDto> {
    return this.dto(user.accountId);
  }

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(updateAccountSchema)) body: UpdateAccountInput): Promise<AccountDto> {
    await this.prisma.account.update({ where: { id: user.accountId }, data: { language: body.language } });
    return this.dto(user.accountId);
  }
}
