import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { requestOtpSchema, verifyOtpSchema, type AuthTokens, type RequestOtpInput, type VerifyOtpInput } from '@hospital/shared';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

@Controller('auth')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class AuthController {
  constructor(
    private readonly otp: OtpService,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  @Post('otp/request')
  @HttpCode(204)
  async requestOtp(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput): Promise<void> {
    await this.otp.request(body.phone);
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(@Body(new ZodPipe(verifyOtpSchema)) body: VerifyOtpInput): Promise<AuthTokens> {
    await this.otp.verify(body.phone, body.code);
    const account = await this.prisma.account.upsert({
      where: { phone: body.phone },
      create: { phone: body.phone },
      update: {},
    });
    const accessToken = await this.jwt.signAsync(
      { sub: account.id, typ: 'patient' },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    return { accessToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
  }
}
