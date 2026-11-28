import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Db } from './db/db.service';
import { expireHolds } from './payments/holds';

async function bootstrap() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  // In production the dev SMS sender would only write login codes into the logs and nobody could sign in.
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_CONSOLE_SMS) throw new Error('No SMS provider is connected. Implement SmsSender for your provider before running in production.');
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.enableCors();
  await app.get(Db).migrate();
  // release unpaid online holds even when nobody is browsing slots
  const sweep = setInterval(() => expireHolds(app.get(Db)).catch(() => undefined), 60_000);
  sweep.unref();
  await app.listen(Number(process.env.PORT ?? 3000));
}
bootstrap();
