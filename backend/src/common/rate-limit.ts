import { CanActivate, ExecutionContext, HttpException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/** Fixed per-process sliding window, keyed by route and client IP. Behind several instances use a shared store (Redis) instead. */
const hits = new Map<string, number[]>();
export const resetRateLimits = () => hits.clear();

export interface Limit { name: string; max: number; windowSec: number }
export const RateLimit = (name: string, max: number, windowSec: number) => SetMetadata('rateLimit', { name, max, windowSec } as Limit);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    if (process.env.RATE_LIMIT_OFF === '1') return true;
    const lim = this.reflector.get<Limit | undefined>('rateLimit', ctx.getHandler());
    if (!lim) return true;
    const req = ctx.switchToHttp().getRequest();
    const key = `${lim.name}:${req.ip}`;
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < lim.windowSec * 1000);
    if (recent.length >= lim.max) {
      hits.set(key, recent);
      throw new HttpException('too_many_requests', 429);
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 50_000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 3600_000) hits.delete(k);
    return true;
  }
}
