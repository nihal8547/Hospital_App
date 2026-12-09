import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { OtpService } from './otp.service.js';
import { ConsoleSmsSender, SMS_SENDER } from './sms.sender.js';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env['JWT_SECRET'];
        if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be set and at least 32 characters');
        return { secret, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [OtpService, AuthGuard, { provide: SMS_SENDER, useClass: ConsoleSmsSender }],
  exports: [AuthGuard, JwtModule],
})
export class AuthModule {}
