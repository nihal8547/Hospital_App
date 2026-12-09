import { Body, Controller, Get, HttpCode, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { staffLoginSchema, type StaffLoginInput, type StaffMeDto } from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { verifyPassword } from './password.js';
import { CurrentStaff, StaffGuard, type StaffUserCtx } from './staff.guard.js';

/** Staff sessions are short: 8 hours, one working shift. */
const STAFF_TOKEN_TTL_SECONDS = 8 * 60 * 60;

@Controller('staff/auth')
export class StaffAuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body(new ZodPipe(staffLoginSchema)) body: StaffLoginInput): Promise<{ accessToken: string; expiresIn: number }> {
    const user = await this.prisma.staffUser.findUnique({ where: { email: body.email } });
    const ok = user?.active ? await verifyPassword(body.password, user.passwordHash) : false;
    if (!user || !ok) {
      await this.audit.record({ actorId: user?.id ?? null, action: 'login-failed', entity: 'StaffUser', entityId: body.email });
      throw new UnauthorizedException('Wrong email or password.');
    }
    await this.prisma.staffUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({ actorId: user.id, action: 'login', entity: 'StaffUser', entityId: user.id });
    const accessToken = await this.jwt.signAsync({ sub: user.id, typ: 'staff' }, { expiresIn: STAFF_TOKEN_TTL_SECONDS });
    return { accessToken, expiresIn: STAFF_TOKEN_TTL_SECONDS };
  }

  @Get('me')
  @UseGuards(StaffGuard)
  async me(@CurrentStaff() staff: StaffUserCtx): Promise<StaffMeDto> {
    const u = await this.prisma.staffUser.findUniqueOrThrow({ where: { id: staff.id } });
    return { id: u.id, email: u.email, name: u.name, role: u.role, practitionerId: u.practitionerId };
  }
}
