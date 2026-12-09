import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { PaymentMethod } from '@hospital/shared';

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface ChargeResult {
  ok: boolean;
  reference: string;
}

export interface PaymentGateway {
  charge(amountQar: number, method: PaymentMethod, description: string): Promise<ChargeResult>;
  refund(reference: string, amountQar: number): Promise<ChargeResult>;
}

/**
 * Dummy gateway: every charge and refund succeeds. No money moves.
 * Replace with the SADAD adapter before launch (see SECURITY.md).
 */
@Injectable()
export class MockPaymentGateway implements PaymentGateway {
  private readonly logger = new Logger('MockPayment');

  async charge(amountQar: number, method: PaymentMethod, description: string): Promise<ChargeResult> {
    if (process.env['NODE_ENV'] === 'production' && process.env['ALLOW_MOCK_PAYMENTS'] !== 'true') {
      throw new Error('MockPaymentGateway must not be used in production');
    }
    const reference = `MOCK-${randomBytes(5).toString('hex').toUpperCase()}`;
    this.logger.log(`charged QAR ${amountQar} via ${method} for ${description} (${reference})`);
    return { ok: true, reference };
  }

  async refund(reference: string, amountQar: number): Promise<ChargeResult> {
    this.logger.log(`refunded QAR ${amountQar} for ${reference}`);
    return { ok: true, reference: `${reference}-R` };
  }
}
