import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, UseGuards, ForbiddenException, ConflictException } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser, Roles } from '../auth/guards';
import { releaseBooking } from './holds';
import { PaymentProvider } from './provider';

const TZ = 'Africa/Cairo';
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(+new Date(s));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

@Controller()
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(private db: Db, private pay: PaymentProvider) {}

  // --- promo codes -----------------------------------------------------------

  @Post('admin/promos') @Roles('admin')
  async createPromo(@Body() b: { code: string; kind: string; value: number; shopId?: number; maxUses?: number; validFrom?: string; validTo?: string }) {
    if (!b?.code || !['percent', 'fixed'].includes(b.kind) || !Number.isInteger(b.value)) throw new BadRequestException('code, kind (percent or fixed) and integer value required');
    try {
      return await this.db.one(
        `INSERT INTO promo_codes(code, kind, value, shop_id, max_uses, valid_from, valid_to) VALUES (upper($1),$2,$3,$4,$5,$6,$7) RETURNING *`,
        [b.code.trim(), b.kind, b.value, b.shopId ?? null, b.maxUses ?? null, b.validFrom ?? null, b.validTo ?? null]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('code_exists');
      if (e.code === '23514' || e.code === '22007') throw new BadRequestException('invalid_promo_values');
      throw e;
    }
  }

  @Get('admin/promos') @Roles('admin')
  promos() { return this.db.query('SELECT * FROM promo_codes ORDER BY id DESC LIMIT 200'); }

  @Patch('admin/promos/:id') @Roles('admin')
  async setPromoActive(@Param('id', ParseIntPipe) id: number, @Body() b: { active: boolean }) {
    const r = await this.db.one('UPDATE promo_codes SET active=$2 WHERE id=$1 RETURNING *', [id, !!b?.active]);
    if (!r) throw new NotFoundException();
    return r;
  }

  // --- refunds ---------------------------------------------------------------

  @Get('admin/payments/needs-refund') @Roles('admin')
  needsRefund() {
    return this.db.query(`SELECT p.*, bk.status AS booking_status FROM payments p JOIN bookings bk ON bk.id=p.booking_id WHERE p.needs_refund AND p.status='paid' ORDER BY p.id`);
  }

  /** Refunds a paid online payment and cancels the visit unless it already happened. */
  @Post('admin/payments/:id/refund') @Roles('admin')
  async refund(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    // The payment row stays locked for the whole call, so two parallel refunds cannot both reach the provider.
    return this.db.tx(async (c) => {
      const p = (await c.query('SELECT p.*, bk.status AS booking_status FROM payments p JOIN bookings bk ON bk.id=p.booking_id WHERE p.id=$1 FOR UPDATE OF p', [id])).rows[0];
      if (!p) throw new NotFoundException();
      if (p.status !== 'paid') throw new BadRequestException('payment_not_paid');
      if (p.booking_status === 'completed') throw new BadRequestException('visit_already_completed');
      await this.pay.refund(p.provider_ref, p.amount_piasters);
      await c.query(`UPDATE payments SET status='refunded', needs_refund=false, refunded_at=now() WHERE id=$1`, [id]);
      if (['booked', 'in_service'].includes(p.booking_status)) {
        await releaseBooking(c, Number(p.booking_id));
      }
      await c.query(`INSERT INTO audit_log(actor_id, action, entity, entity_id, details) VALUES ($1,'payment.refund','payment',$2,$3)`, [u.id, id, { amount: p.amount_piasters }]);
      return { ok: true };
    });
  }

  // --- payouts ---------------------------------------------------------------

  /**
   * Builds one pending payout per shop for online-paid visits completed in the period that no payout has covered yet.
   * Cash visits are not included: the shop already collected them. The fee percentage defaults to PLATFORM_FEE_PCT (0 if unset).
   */
  @Post('admin/payouts/generate') @Roles('admin')
  async generate(@CurrentUser() u: AuthUser, @Body() b: { periodStart: string; periodEnd: string; feePct?: number }) {
    if (!isDate(b?.periodStart) || !isDate(b?.periodEnd) || b.periodEnd < b.periodStart) throw new BadRequestException('periodStart and periodEnd (YYYY-MM-DD) required');
    const fee = b.feePct ?? Number(process.env.PLATFORM_FEE_PCT ?? 0);
    if (!(fee >= 0 && fee <= 100)) throw new BadRequestException('feePct must be 0 to 100');
    return this.db.tx(async (c) => {
      const shops = (await c.query(
        `SELECT DISTINCT bk.shop_id FROM bookings bk JOIN payments p ON p.booking_id=bk.id AND p.status='paid'
         WHERE bk.status='completed' AND bk.payment_method='online' AND bk.payout_id IS NULL
           AND bk.starts_at >= ($1::date::timestamp AT TIME ZONE $3) AND bk.starts_at < (($2::date + 1)::timestamp AT TIME ZONE $3) ORDER BY 1`, [b.periodStart, b.periodEnd, TZ])).rows;
      const created = [];
      for (const s of shops) {
        const payout = (await c.query(
          `INSERT INTO payouts(shop_id, period_start, period_end, gross_piasters, fee_pct, fee_piasters, net_piasters) VALUES ($1,$2,$3,0,$4,0,0) RETURNING id`,
          [s.shop_id, b.periodStart, b.periodEnd, fee])).rows[0];
        const sum = (await c.query(
          `WITH picked AS (
             UPDATE bookings bk SET payout_id=$1 FROM payments p
             WHERE p.booking_id=bk.id AND p.status='paid' AND bk.shop_id=$2 AND bk.status='completed' AND bk.payment_method='online' AND bk.payout_id IS NULL
               AND bk.starts_at >= ($3::date::timestamp AT TIME ZONE $5) AND bk.starts_at < (($4::date + 1)::timestamp AT TIME ZONE $5)
             RETURNING bk.total_piasters)
           SELECT COALESCE(sum(total_piasters),0)::int AS gross FROM picked`, [payout.id, s.shop_id, b.periodStart, b.periodEnd, TZ])).rows[0];
        const feeP = Math.round((sum.gross * fee) / 100);
        created.push((await c.query(
          `UPDATE payouts SET gross_piasters=$2, fee_piasters=$3, net_piasters=$4 WHERE id=$1 RETURNING *`, [payout.id, sum.gross, feeP, sum.gross - feeP])).rows[0]);
      }
      await c.query(`INSERT INTO audit_log(actor_id, action, entity, details) VALUES ($1,'payouts.generate','payout',$2)`, [u.id, { ...b, created: created.length }]);
      return { created };
    });
  }

  @Get('admin/payouts') @Roles('admin')
  payouts(@Query('status') status?: string) {
    return this.db.query(
      `SELECT po.*, s.name_ar AS shop_name_ar FROM payouts po JOIN shops s ON s.id=po.shop_id WHERE ($1::text IS NULL OR po.status=$1) ORDER BY po.id DESC LIMIT 200`, [status ?? null]);
  }

  @Patch('admin/payouts/:id/paid') @Roles('admin')
  async markPaid(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { reference?: string }) {
    const r = await this.db.one(`UPDATE payouts SET status='paid', paid_at=now(), reference=$2 WHERE id=$1 AND status='pending' RETURNING *`, [id, b?.reference ?? null]);
    if (!r) throw new NotFoundException('payout_not_found_or_already_paid');
    await this.db.query(`INSERT INTO audit_log(actor_id, action, entity, entity_id) VALUES ($1,'payout.paid','payout',$2)`, [u.id, id]);
    return r;
  }

  @Get('shops/:id/payouts')
  async shopPayouts(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const s = await this.db.one('SELECT owner_id FROM shops WHERE id=$1', [id]);
    if (!s) throw new NotFoundException();
    if (u.role !== 'admin' && Number(s.owner_id) !== u.id) throw new ForbiddenException();
    return this.db.query('SELECT * FROM payouts WHERE shop_id=$1 ORDER BY id DESC LIMIT 100', [id]);
  }

  /** Platform money overview for a period (by payment date). */
  @Get('admin/finance') @Roles('admin')
  async finance(@Query('from') from?: string, @Query('to') to?: string) {
    const f = from ?? today().slice(0, 8) + '01', t = to ?? today();
    if (!isDate(f) || !isDate(t) || t < f) throw new BadRequestException('from and to must be YYYY-MM-DD');
    const lo = `($1::date::timestamp AT TIME ZONE '${TZ}')`, hi = `(($2::date + 1)::timestamp AT TIME ZONE '${TZ}')`;
    const [pay, ref, open, fees] = await Promise.all([
      this.db.one(`SELECT COALESCE(sum(amount_piasters),0)::int AS collected, count(*)::int AS n FROM payments WHERE paid_at >= ${lo} AND paid_at < ${hi}`, [f, t]),
      this.db.one(`SELECT COALESCE(sum(amount_piasters),0)::int AS refunded, count(*)::int AS n FROM payments WHERE status='refunded' AND refunded_at >= ${lo} AND refunded_at < ${hi}`, [f, t]),
      this.db.one(`SELECT count(*)::int AS needs_refund, COALESCE(sum(amount_piasters),0)::int AS amount FROM payments WHERE needs_refund AND status='paid'`),
      this.db.one(`SELECT COALESCE(sum(fee_piasters),0)::int AS fees, COALESCE(sum(net_piasters) FILTER (WHERE status='pending'),0)::int AS owed_pending,
                          COALESCE(sum(net_piasters) FILTER (WHERE status='paid'),0)::int AS paid_out FROM payouts`),
    ]);
    return { from: f, to: t, collected: pay, refunded: ref, awaitingRefund: open, payouts: fees };
  }
}
