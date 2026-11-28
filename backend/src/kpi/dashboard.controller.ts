import { BadRequestException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser, Roles } from '../auth/guards';
import { isMet, Metric } from './metrics';
import { metricValue } from './kpi.controller';

const TZ = 'Africa/Cairo';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const monthStart = () => today().slice(0, 8) + '01';
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(+new Date(s));

function range(from?: string, to?: string) {
  const f = from ?? monthStart(), t = to ?? today();
  if (!isDate(f) || !isDate(t) || t < f) throw new BadRequestException('from and to must be YYYY-MM-DD, to not before from');
  return { f, t };
}
const WIN = `bk.starts_at >= ($2::date::timestamp AT TIME ZONE '${TZ}') AND bk.starts_at < (($3::date + 1)::timestamp AT TIME ZONE '${TZ}')`;

@Controller()
@UseGuards(AuthGuard)
export class DashboardController {
  constructor(private db: Db) {}

  /** The signed-in barber's earnings, behaviour and KPI progress. Earnings use the barber's commission share of completed visits. */
  @Get('barbers/me/dashboard')
  async barber(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    const { f, t } = range(from, to);
    const mine = await this.db.query(`SELECT b.id, b.commission_pct, b.avg_rating, b.review_count, s.name_ar AS shop_name_ar FROM barbers b JOIN shops s ON s.id=b.shop_id WHERE b.user_id=$1 AND b.status='active'`, [u.id]);
    if (!mine.length) throw new ForbiddenException('not_a_barber');
    const out = [];
    for (const b of mine) out.push(await this.statsFor(Number(b.id), f, t, b));
    return { from: f, to: t, barbers: out };
  }

  /** A shop owner (or admin) looks at one barber's numbers. */
  @Get('barbers/:id/dashboard')
  async barberById(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Query('from') from?: string, @Query('to') to?: string) {
    const { f, t } = range(from, to);
    const b = await this.db.one('SELECT b.id, b.commission_pct, b.avg_rating, b.review_count, s.owner_id, b.user_id FROM barbers b JOIN shops s ON s.id=b.shop_id WHERE b.id=$1', [id]);
    if (!b) throw new NotFoundException();
    if (u.role !== 'admin' && Number(b.owner_id) !== u.id && Number(b.user_id) !== u.id) throw new ForbiddenException();
    return { from: f, to: t, ...(await this.statsFor(id, f, t, b)) };
  }

  private async statsFor(barberId: number, f: string, t: string, b: any) {
    const totals = await this.db.one(
      `SELECT count(*) FILTER (WHERE bk.status='completed')::int AS completed,
              count(*) FILTER (WHERE bk.status='no_show')::int AS no_shows,
              count(*) FILTER (WHERE bk.status='cancelled')::int AS cancelled,
              count(*) FILTER (WHERE bk.status='completed' AND bk.voucher_id IS NOT NULL)::int AS free_visits,
              COALESCE(sum(bk.total_piasters) FILTER (WHERE bk.status='completed'),0)::int AS revenue_piasters
       FROM bookings bk WHERE bk.barber_id=$1 AND ${WIN}`, [barberId, f, t]);
    const daily = await this.db.query(
      `SELECT (bk.starts_at AT TIME ZONE '${TZ}')::date::text AS day, count(*)::int AS visits, COALESCE(sum(bk.total_piasters),0)::int AS revenue_piasters
       FROM bookings bk WHERE bk.barber_id=$1 AND bk.status='completed' AND ${WIN} GROUP BY 1 ORDER BY 1`, [barberId, f, t]);
    const behaviour: Record<string, number | null> = {};
    for (const m of ['on_time_rate', 'no_show_rate', 'repeat_client_rate', 'avg_rating'] as Metric[]) behaviour[m] = await metricValue(this.db, m, barberId, f, t);
    const share = Number(b.commission_pct) / 100;
    const kpis = await this.db.query(
      `SELECT a.id, d.metric, d.name_ar, d.name_en, d.comparison, a.target_value::float AS target, a.period_start::text, a.period_end::text
       FROM kpi_assignments a JOIN kpi_definitions d ON d.id=a.kpi_id WHERE a.barber_id=$1 AND a.period_end >= $2::date AND a.period_start <= $3::date ORDER BY a.period_end, a.id`, [barberId, f, t]);
    const kpiProgress = await Promise.all(kpis.map(async (k) => {
      const value = await metricValue(this.db, k.metric, barberId, k.period_start, k.period_end);
      const pct = value === null || !k.target ? null : Math.round((value / k.target) * 100);
      return { ...k, value, progress_pct: k.comparison === 'at_least' ? pct : null, met: isMet(k.comparison, value, k.target) };
    }));
    return {
      barberId, shopName: b.shop_name_ar,
      visits: { completed: totals!.completed, free: totals!.free_visits, noShows: totals!.no_shows, cancelled: totals!.cancelled },
      earnings: { revenuePiasters: totals!.revenue_piasters, commissionPct: Number(b.commission_pct), barberSharePiasters: Math.round(totals!.revenue_piasters * share), daily },
      behaviour, rating: { average: b.avg_rating === null ? null : Number(b.avg_rating), count: b.review_count },
      kpis: kpiProgress,
    };
  }

  /** Admin overview of the whole platform for a period. */
  @Get('admin/overview')
  @Roles('admin')
  async overview(@Query('from') from?: string, @Query('to') to?: string) {
    const { f, t } = range(from, to);
    const w = `bk.starts_at >= ($1::date::timestamp AT TIME ZONE '${TZ}') AND bk.starts_at < (($2::date + 1)::timestamp AT TIME ZONE '${TZ}')`;
    const [users, shops, bookings, top] = await Promise.all([
      this.db.query(`SELECT role, count(*)::int AS n FROM users GROUP BY role ORDER BY role`),
      this.db.query(`SELECT status, count(*)::int AS n FROM shops GROUP BY status ORDER BY status`),
      this.db.one(
        `SELECT count(*)::int AS total, count(*) FILTER (WHERE status='completed')::int AS completed, count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
                count(*) FILTER (WHERE status='no_show')::int AS no_shows, COALESCE(sum(total_piasters) FILTER (WHERE status='completed'),0)::int AS revenue_piasters
         FROM bookings bk WHERE ${w}`, [f, t]),
      this.db.query(
        `SELECT b.id, u.name, s.name_ar AS shop_name_ar, count(*)::int AS completed, COALESCE(sum(bk.total_piasters),0)::int AS revenue_piasters, b.avg_rating
         FROM bookings bk JOIN barbers b ON b.id=bk.barber_id JOIN users u ON u.id=b.user_id JOIN shops s ON s.id=b.shop_id
         WHERE bk.status='completed' AND ${w} GROUP BY b.id, u.name, s.name_ar ORDER BY completed DESC, b.id LIMIT 10`, [f, t]),
    ]);
    return { from: f, to: t, users, shops, bookings, topBarbers: top };
  }

  /** Shop owner dashboard: revenue and visits per barber. */
  @Get('shops/:id/dashboard')
  async shop(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Query('from') from?: string, @Query('to') to?: string) {
    const { f, t } = range(from, to);
    const s = await this.db.one('SELECT owner_id FROM shops WHERE id=$1', [id]);
    if (!s) throw new NotFoundException();
    if (u.role !== 'admin' && Number(s.owner_id) !== u.id) throw new ForbiddenException();
    const barbers = await this.db.query(
      `SELECT b.id, u.name, count(*) FILTER (WHERE bk.status='completed')::int AS completed, COALESCE(sum(bk.total_piasters) FILTER (WHERE bk.status='completed'),0)::int AS revenue_piasters,
              count(*) FILTER (WHERE bk.status='no_show')::int AS no_shows, b.avg_rating
       FROM barbers b JOIN users u ON u.id=b.user_id LEFT JOIN bookings bk ON bk.barber_id=b.id AND ${WIN.replace('$2', '$2').replace('$3', '$3')}
       WHERE b.shop_id=$1 AND b.status='active' GROUP BY b.id, u.name, b.avg_rating ORDER BY revenue_piasters DESC`, [id, f, t]);
    const loyalty = await this.db.one(
      `SELECT (SELECT count(*)::int FROM vouchers WHERE shop_id=$1) AS vouchers_issued, (SELECT count(*)::int FROM vouchers WHERE shop_id=$1 AND status='used') AS vouchers_used`, [id]);
    return { from: f, to: t, barbers, loyalty, totalRevenuePiasters: barbers.reduce((a, x) => a + x.revenue_piasters, 0) };
  }
}
