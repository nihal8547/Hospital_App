import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureHttp } from './http-setup.js';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: use the real environment.
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    // Keeps the raw bytes so inbound webhook signatures can be checked.
    rawBody: true,
    // Never log request bodies: they carry health data.
    logger: ['error', 'warn', 'log'],
  });
  configureHttp(app);
  app.enableShutdownHooks();
  await app.listen(process.env['PORT'] ?? 3000);
}
await bootstrap();
