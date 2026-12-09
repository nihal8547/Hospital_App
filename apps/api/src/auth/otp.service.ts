import { HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { SMS_SENDER, type SmsSender } from './sms.sender.js';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_REQUESTS = 3;
export const OTP_REQUEST_WINDOW_MS = 10 * 60 * 1000;

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
  ) {}

  private hash(phone: string, code: string): string {
    const pepper = process.env['OTP_PEPPER'];
    if (!pepper) throw new Error('OTP_PEPPER is not set');
    return createHmac('sha256', pepper).update(`${phone}:${code}`).digest('hex');
  }

  async request(phone: string, now = new Date()): Promise<void> {
    const recent = await this.prisma.otpChallenge.count({
      where: { phone, createdAt: { gt: new Date(now.getTime() - OTP_REQUEST_WINDOW_MS) } },
    });
    if (recent >= OTP_MAX_REQUESTS) {
      throw new HttpException('Too many codes requested. Try again in a few minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.prisma.otpChallenge.create({
      data: { phone, codeHash: this.hash(phone, code), expiresAt: new Date(now.getTime() + OTP_TTL_MS) },
    });
    await this.sms.send(phone, `Your verification code is ${code}. It expires in 5 minutes.`);
  }

  /** Returns normally when the code is right; throws 401 otherwise. */
  async verify(phone: string, code: string, now = new Date()): Promise<void> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new UnauthorizedException('Code expired or not found. Request a new one.');
    }
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(this.hash(phone, code), 'hex');
    const ok = expected.length === actual.length && timingSafeEqual(expected, actual);
    if (!ok) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Wrong code.');
    }
    // Consume atomically so the same code cannot be used twice.
    const consumed = await this.prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) throw new UnauthorizedException('Code already used.');
  }
}
