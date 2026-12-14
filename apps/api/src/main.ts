import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env } from './config/env';

async function bootstrap() {
  const e = env(); // fail fast on a bad environment
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true });
  app.disable('x-powered-by');
  // Trust only the proxies in front of us (Caddy, or Vercel + Cloud Run) so req.ip is the real visitor (rate limits, audit).
  app.set('trust proxy', e.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '200kb' });
  app.enableCors({ origin: e.WEB_ORIGINS, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  app.enableShutdownHooks();
  await app.listen(e.PORT, '0.0.0.0');
  new Logger('API').log(`Listening on port ${e.PORT} (${e.NODE_ENV})`);
}

void bootstrap();
