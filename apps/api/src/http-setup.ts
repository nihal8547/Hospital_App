import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

/** HTTP hardening shared by main.ts and the e2e tests. Create the app with bodyParser: false. */
export function configureHttp(app: NestExpressApplication): void {
  app.disable('x-powered-by');
  app.use(helmet());
  // Health data must never sit in a browser, proxy or CDN cache.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  // Large enough for an EMR import bundle; everything else is far smaller.
  app.useBodyParser('json', { limit: '5mb' });
  app.useBodyParser('text', { limit: '2mb', type: ['text/plain', 'x-application/hl7-v2+er7'] });
  app.enableCors({ origin: process.env['CORS_ORIGINS']?.split(',') ?? false });
}
