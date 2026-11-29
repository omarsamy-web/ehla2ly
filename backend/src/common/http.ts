import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { NextFunction, Request, Response } from 'express';

/** Unexpected errors are logged with their cause and answered with a generic 500; malformed input that reaches the database is a 400. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private log = new Logger('Http');
  catch(e: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof HttpException) return res.status(e.getStatus()).json(e.getResponse());
    // Postgres: 22P02 bad text representation, 22003 out of range, 22007/22008 bad date, 23503 foreign key, 23514 check
    if (['22P02', '22003', '22007', '22008', '22001'].includes(e?.code)) return res.status(400).json({ statusCode: 400, message: 'invalid_input', error: 'Bad Request' });
    if (e?.type === 'entity.too.large') return res.status(413).json({ statusCode: 413, message: 'payload_too_large', error: 'Payload Too Large' });
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ statusCode: 400, message: 'invalid_input', error: 'Bad Request' });
    Sentry.captureException(e); // no-op unless SENTRY_DSN is set
    this.log.error(`${e?.code ?? ''} ${e?.message ?? e}`, e?.stack);
    return res.status(500).json({ statusCode: 500, message: 'server_error', error: 'Internal Server Error' });
  }
}

/** Baseline security headers for a JSON API. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
}

/** CORS_ORIGINS="https://app.example.com,https://admin.example.com". Unset outside production means any origin (development). */
export function corsOptions() {
  const list = (process.env.CORS_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!list.length) return { origin: process.env.NODE_ENV === 'production' ? false : true };
  return { origin: list, credentials: false, maxAge: 600 };
}
