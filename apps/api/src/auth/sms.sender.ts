import { Injectable, Logger } from '@nestjs/common';

export const SMS_SENDER = Symbol('SMS_SENDER');

export interface SmsSender {
  send(phone: string, text: string): Promise<void>;
}

/**
 * Development sender: prints the message to the API log.
 * Production uses an Ooredoo or Vodafone Qatar bulk SMS adapter (not built yet).
 */
@Injectable()
export class ConsoleSmsSender implements SmsSender {
  private readonly logger = new Logger('SMS');

  async send(phone: string, text: string): Promise<void> {
    if (process.env['NODE_ENV'] === 'production') {
      throw new Error('ConsoleSmsSender must not be used in production');
    }
    this.logger.log(`to ${phone}: ${text}`);
  }
}
