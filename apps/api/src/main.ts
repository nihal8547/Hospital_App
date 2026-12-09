import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: use the real environment.
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    // Never log request bodies: they carry health data.
    logger: ['error', 'warn', 'log'],
  });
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
  app.enableShutdownHooks();
  await app.listen(process.env['PORT'] ?? 3000);
}
await bootstrap();
