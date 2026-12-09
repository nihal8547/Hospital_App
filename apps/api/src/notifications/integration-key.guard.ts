import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

/**
 * Guards the /internal/* routes that n8n calls. n8n sends the shared secret in
 * the X-Integration-Key header. With no key configured, every call is refused.
 */
@Injectable()
export class IntegrationKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env['N8N_INTEGRATION_KEY'];
    const given = context.switchToHttp().getRequest<Request>().header('x-integration-key');
    if (!expected || expected.length < 32 || !given) throw new UnauthorizedException();
    const a = createHash('sha256').update(given).digest();
    const b = createHash('sha256').update(expected).digest();
    if (!timingSafeEqual(a, b)) throw new UnauthorizedException();
    return true;
  }
}
