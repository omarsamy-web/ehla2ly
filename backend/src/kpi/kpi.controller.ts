import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser, Roles } from '../auth/guards';
import { isMet, METRIC_SQL, METRICS, Metric } from './metrics';

const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(+new Date(s));

export async function metricValue(db: Db, metric: Metric, barberId: number, from: string, to: string): Promise<number | null> {
  const row = await db.one(METRIC_SQL[metric], [barberId, from, to]);
  return row?.v === null || row?.v === undefined ? null : Number(row.v);
}

@Controller('admin/kpis')
@UseGuards(AuthGuard)
@Roles('admin')
export class KpiAdminController {
  constructor(private db: Db) {}

  @Get('metrics')
  metrics() { return METRICS; }

  @Post()
  async define(@Body() b: { metric: string; nameAr: string; nameEn?: string; comparison: string }) {
    if (!(METRICS as readonly string[]).includes(b?.metric)) throw new BadRequestException(`metric must be one of ${METRICS.join(', ')}`);
    if (!b.nameAr || !['at_least', 'at_most'].includes(b.comparison)) throw new BadRequestException('nameAr and comparison (at_least or at_most) required');
    return this.db.one('INSERT INTO kpi_definitions(metric, name_ar, name_en, comparison) VALUES ($1,$2,$3,$4) RETURNING *', [b.metric, b.nameAr, b.nameEn ?? null, b.comparison]);
  }

  @Get()
  list() { return this.db.query('SELECT * FROM kpi_definitions ORDER BY id'); }

  /** Give a target to one barber, every barber of a shop, or every active barber. Re-assigning the same period updates the target. */
  @Post(':id/assign')
  async assign(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number,
    @Body() b: { target: number; periodStart: string; periodEnd: string; barberId?: number; shopId?: number; all?: boolean }) {
    if (!(await this.db.one('SELECT 1 FROM kpi_definitions WHERE id=$1', [id]))) throw new NotFoundException();
    if (typeof b?.target !== 'number' || !isDate(b.periodStart) || !isDate(b.periodEnd) || b.periodEnd < b.periodStart) throw new BadRequestException('target, periodStart, periodEnd (YYYY-MM-DD) required');
    if (!b.barberId && !b.shopId && !b.all) throw new BadRequestException('choose barberId, shopId or all');
    const barbers = await this.db.query(
      `SELECT id FROM barbers WHERE status='active' AND ($1::bigint IS NULL OR id=$1) AND ($2::bigint IS NULL OR shop_id=$2)`, [b.barberId ?? null, b.shopId ?? null]);
    if (!barbers.length) throw new NotFoundException('no_matching_barbers');
    return this.db.tx(async (c) => {
      for (const br of barbers) {
        await c.query(
          `INSERT INTO kpi_assignments(kpi_id, barber_id, target_value, period_start, period_end, assigned_by) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (kpi_id, barber_id, period_start, period_end) DO UPDATE SET target_value=$3, assigned_by=$6`,
          [id, br.id, b.target, b.periodStart, b.periodEnd, u.id]);
      }
      await c.query(`INSERT INTO audit_log(actor_id, action, entity, entity_id, details) VALUES ($1,'kpi.assign','kpi',$2,$3)`, [u.id, id, { barbers: barbers.length, target: b.target }]);
      return { assigned: barbers.length };
    });
  }

  @Delete('assignments/:id')
  async unassign(@Param('id', ParseIntPipe) id: number) {
    const r = await this.db.one('DELETE FROM kpi_assignments WHERE id=$1 RETURNING id', [id]);
    if (!r) throw new NotFoundException();
    return { ok: true };
  }

  /** Every assignment with its live value, for the admin KPI screen. */
  @Get('progress')
  async progress(@Query('barberId') barberId?: string, @Query('shopId') shopId?: string) {
    const rows = await this.db.query(
      `SELECT a.id, a.barber_id, u.name AS barber_name, d.id AS kpi_id, d.metric, d.name_ar, d.name_en, d.comparison, a.target_value::float AS target,
              a.period_start::text, a.period_end::text
       FROM kpi_assignments a JOIN kpi_definitions d ON d.id=a.kpi_id JOIN barbers b ON b.id=a.barber_id JOIN users u ON u.id=b.user_id
       WHERE ($1::bigint IS NULL OR a.barber_id=$1) AND ($2::bigint IS NULL OR b.shop_id=$2) ORDER BY a.period_end DESC, a.id LIMIT 500`,
      [barberId ? Number(barberId) : null, shopId ? Number(shopId) : null]);
    return Promise.all(rows.map(async (r) => {
      const value = await metricValue(this.db, r.metric, Number(r.barber_id), r.period_start, r.period_end);
      return { ...r, value, met: isMet(r.comparison, value, r.target) };
    }));
  }
}
