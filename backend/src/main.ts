import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import * as Sentry from '@sentry/node';
import { AppModule } from './app.module';
import { assertConfig } from './config';
import { AllExceptionsFilter, corsOptions, securityHeaders } from './common/http';
import { Db } from './db/db.service';
import { expireHolds } from './payments/holds';
import { purgeOldRows } from './db/purge';

async function bootstrap() {
  assertConfig();
  if (process.env.SENTRY_DSN) Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV, release: process.env.GIT_SHA });
  const app = await NestFactory.create(AppModule, { rawBody: true, bodyParser: true });
  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  // TRUST_PROXY=1 when running behind one reverse proxy / load balancer, so rate limits see the real client IP
  if (process.env.TRUST_PROXY) http.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
  app.use(securityHeaders);
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors(corsOptions());
  app.enableShutdownHooks();
  const db = app.get(Db);
  await db.migrate();
  const log = new Logger('Jobs');
  // release unpaid online holds even when nobody is browsing slots
  const sweep = setInterval(() => expireHolds(db).catch((e) => log.error(`expireHolds: ${e.message}`)), 60_000);
  const purge = setInterval(() => purgeOldRows(db).catch((e) => log.error(`purge: ${e.message}`)), 6 * 3600_000);
  sweep.unref(); purge.unref();
  await app.listen(Number(process.env.PORT ?? 3000));
}
bootstrap().catch((e) => { console.error(e.message ?? e); process.exit(1); });
