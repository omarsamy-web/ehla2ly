import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Db } from './db/db.service';
import { expireHolds } from './payments/holds';

async function bootstrap() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableCors();
  await app.get(Db).migrate();
  // release unpaid online holds even when nobody is browsing slots
  const sweep = setInterval(() => expireHolds(app.get(Db)).catch(() => undefined), 60_000);
  sweep.unref();
  await app.listen(Number(process.env.PORT ?? 3000));
}
bootstrap();
