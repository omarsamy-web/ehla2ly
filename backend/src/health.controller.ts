import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Db } from './db/db.service';

@Controller()
export class HealthController {
  constructor(private db: Db) {}
  /** Liveness: the process is up. */
  @Get('health') health() { return { ok: true }; }
  /** Readiness: the database answers. Point the load balancer and uptime monitor here. */
  @Get('ready')
  async ready() {
    try { await this.db.one('SELECT 1'); return { ok: true }; } catch { throw new ServiceUnavailableException('database_unavailable'); }
  }
}
