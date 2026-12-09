import { Global, Module } from '@nestjs/common';
import { MockPaymentGateway, PAYMENT_GATEWAY } from './payment.gateway.js';

@Global()
@Module({ providers: [{ provide: PAYMENT_GATEWAY, useClass: MockPaymentGateway }], exports: [PAYMENT_GATEWAY] })
export class PaymentsModule {}
