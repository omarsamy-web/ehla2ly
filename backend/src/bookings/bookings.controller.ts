import { BadGatewayException, BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/guards';
import { applyPromo, expireHolds, HOLD_MINUTES, REFUND_WINDOW_HOURS, redeemPromo, releaseBooking, releasePromo } from '../payments/holds';
import { PaymentProvider } from '../payments/provider';
import { slotsFor } from './slots';
import { text, toId } from '../common/input';
import { awardReferral } from '../growth/referrals';

const TZ = 'Africa/Cairo';
/** Most unfinished bookings one client may hold at once (blocks slot hoarding). Override with MAX_OPEN_BOOKINGS. */
const maxOpen = () => Number(process.env.MAX_OPEN_BOOKINGS ?? 5);
/** A barber may start a visit at most this many minutes before its booked time. */
const START_EARLY_MIN = 15;
const NEXT: Record<string, string[]> = { booked: ['in_service', 'completed', 'no_show'], in_service: ['completed'] };

@Controller('bookings')
@UseGuards(AuthGuard)
export class BookingsController {
  constructor(private db: Db, private pay: PaymentProvider) {}

  @Post()
  async create(@CurrentUser() u: AuthUser, @Body() b: { barberId: number; serviceIds: number[]; startsAt: string; voucherId?: number; promoCode?: string; paymentMethod?: 'cash' | 'online'; useCredits?: boolean }) {
    const start = new Date(b?.startsAt);
    // ids are returned as strings by the API, so numeric strings are accepted back
    const barberId = toId(b?.barberId);
    const serviceIdList = Array.isArray(b?.serviceIds) ? b.serviceIds.map(toId) : [];
    if (!barberId || !serviceIdList.length || serviceIdList.length > 20 || serviceIdList.some((x) => !x) || isNaN(+start)) throw new BadRequestException('barberId, serviceIds, startsAt required');
    const voucherRef = b.voucherId === undefined || b.voucherId === null ? null : toId(b.voucherId);
    if (b.voucherId !== undefined && b.voucherId !== null && !voucherRef) throw new BadRequestException('invalid_voucher');
    if (b.promoCode !== undefined && (typeof b.promoCode !== 'string' || b.promoCode.length > 40)) throw new BadRequestException('invalid_promo');
    if (start.getTime() <= Date.now()) throw new BadRequestException('start_in_past');
    if (start.getUTCMinutes() % 15 || start.getUTCSeconds()) throw new BadRequestException('start_must_be_on_15_minute_grid');
    const ids = [...new Set(serviceIdList as number[])];
    const method = b.paymentMethod ?? 'cash';
    if (!['cash', 'online'].includes(method)) throw new BadRequestException('paymentMethod must be cash or online');
    if (method === 'online' && process.env.NODE_ENV === 'production' && this.pay.name === 'sandbox') throw new BadRequestException('online_payments_unavailable');
    if (b.voucherId && b.promoCode) throw new BadRequestException('voucher_and_promo_cannot_combine');
    await expireHolds(this.db);

    try {
      const booking = await this.db.tx(async (c) => {
        if (process.env.REQUIRE_PHONE_VERIFICATION === '1') {
          const v = (await c.query('SELECT phone_verified_at FROM users WHERE id=$1', [u.id])).rows[0];
          if (!v?.phone_verified_at) throw new ForbiddenException('phone_not_verified');
        }
        // lock this client's row so parallel requests cannot all pass the open-bookings check
        await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [u.id]);
        const open = (await c.query(`SELECT count(*)::int AS n FROM bookings WHERE client_id=$1 AND status IN ('pending_payment','booked') AND starts_at > now()`, [u.id])).rows[0].n;
        if (open >= maxOpen()) throw new ConflictException('too_many_open_bookings');
        const barber = (await c.query(`SELECT id, shop_id, user_id FROM barbers WHERE id=$1 AND status='active'`, [barberId])).rows[0];
        if (!barber) throw new NotFoundException('barber_not_found');
        if (Number(barber.user_id) === u.id) throw new BadRequestException('cannot_book_yourself');
        const shop = (await c.query(`SELECT status FROM shops WHERE id=$1`, [barber.shop_id])).rows[0];
        if (shop.status !== 'active') throw new NotFoundException('shop_not_active');
        const svc = (await c.query(`SELECT id, duration_min, price_piasters FROM services WHERE id = ANY($1) AND shop_id=$2 AND active`, [ids, barber.shop_id])).rows;
        if (svc.length !== ids.length) throw new BadRequestException('invalid_services');
        const minutes = svc.reduce((a, s) => a + s.duration_min, 0);
        let total = svc.reduce((a, s) => a + s.price_piasters, 0);

        // a loyalty voucher makes the visit free; lock it so it cannot be spent twice
        let voucherId: number | null = null;
        if (voucherRef !== null) {
          const v = (await c.query(
            `SELECT id FROM vouchers WHERE id=$1 AND client_id=$2 AND shop_id=$3 AND status='available' AND expires_at > now() FOR UPDATE`,
            [voucherRef, u.id, barber.shop_id])).rows[0];
          if (!v) throw new BadRequestException('invalid_voucher');
          voucherId = Number(v.id);
          total = 0;
        }

        let discount = 0;
        let promoId: number | null = null;
        if (b.promoCode) ({ discount, promoId } = await applyPromo(c, b.promoCode, u.id, barber.shop_id, total));
        total -= discount;

        // spend referral credit; lock the user row so two bookings cannot spend the same balance
        let credit = 0;
        if (b.useCredits && total > 0) {
          await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [u.id]);
          const bal = (await c.query('SELECT COALESCE(sum(amount_piasters),0)::int AS b FROM credit_ledger WHERE user_id=$1', [u.id])).rows[0].b;
          credit = Math.max(0, Math.min(bal, total));
          total -= credit;
        }
        // an online booking holds the slot until the payment arrives; a free one needs no payment
        const online = method === 'online' && total > 0;

        // the whole visit must sit inside one of the barber's working windows (Cairo local time)
        const fits = (await c.query(
          `SELECT 1 FROM working_hours wh, LATERAL (SELECT ($1::timestamptz AT TIME ZONE $4) AS ls) t
           WHERE wh.barber_id=$2 AND wh.weekday = extract(dow FROM t.ls)::int
             AND t.ls::time >= wh.start_time AND (t.ls + make_interval(mins => $3))::time <= wh.end_time
             AND (t.ls + make_interval(mins => $3))::date = t.ls::date LIMIT 1`,
          [start.toISOString(), barberId, minutes, TZ])).rows[0];
        if (!fits) throw new BadRequestException('outside_working_hours');

        const booking = (await c.query(
          `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, total_piasters, voucher_id, discount_piasters, promo_code_id, status, payment_method, hold_expires_at, credit_piasters)
           VALUES ($1,$2,$3,$4, $4::timestamptz + make_interval(mins => $5), $6, $7, $8, $9, $10, $11, CASE WHEN $10='pending_payment' THEN now() + make_interval(mins => $12) END, $13) RETURNING *`,
          [u.id, barberId, barber.shop_id, start.toISOString(), minutes, total, voucherId, discount, promoId,
           online ? 'pending_payment' : 'booked', online ? 'online' : 'cash', HOLD_MINUTES, credit])).rows[0];
        if (credit > 0) await c.query(`INSERT INTO credit_ledger(user_id, amount_piasters, reason, booking_id) VALUES ($1,$2,'used',$3)`, [u.id, -credit, booking.id]);
        if (promoId) await redeemPromo(c, promoId, u.id, booking.id);
        if (online) await c.query(`INSERT INTO payments(booking_id, provider, amount_piasters) VALUES ($1,$2,$3)`, [booking.id, this.pay.name, total]);
        if (voucherId) await c.query(`UPDATE vouchers SET status='used', used_on_booking_id=$2 WHERE id=$1`, [voucherId, booking.id]);
        for (const s of svc) await c.query('INSERT INTO booking_services(booking_id, service_id, price_piasters) VALUES ($1,$2,$3)', [booking.id, s.id, s.price_piasters]);
        return booking;
      });
      if (booking.status !== 'pending_payment') return booking;
      return { ...booking, payment: await this.startCharge(booking, u.id) };
    } catch (e: any) {
      if (e.code === '23P01') throw new ConflictException('slot_taken'); // exclusion constraint: overlapping booking
      throw e;
    }
  }

  /** Asks the provider for a payment page. If it fails the hold is released so the slot is not stuck. */
  private async startCharge(booking: any, clientId: number) {
    const pay = (await this.db.one('SELECT id, amount_piasters FROM payments WHERE booking_id=$1 AND status=$2', [booking.id, 'pending']))!;
    const phone = (await this.db.one('SELECT phone FROM users WHERE id=$1', [clientId]))!.phone;
    try {
      const ch = await this.pay.createCharge({ paymentId: Number(pay.id), amountPiasters: pay.amount_piasters, customerPhone: phone });
      await this.db.query('UPDATE payments SET provider_ref=$2, payment_url=$3 WHERE id=$1', [pay.id, ch.providerRef, ch.paymentUrl]);
      return { id: Number(pay.id), amountPiasters: pay.amount_piasters, paymentUrl: ch.paymentUrl, holdExpiresAt: booking.hold_expires_at };
    } catch {
      await this.db.tx((c) => releaseBooking(c, Number(booking.id)));
      throw new BadGatewayException('payment_provider_unavailable');
    }
  }

  @Get('mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.db.query(
      `SELECT bk.*, s.name_ar AS shop_name_ar, s.name_en AS shop_name_en, bu.name AS barber_name, EXISTS(SELECT 1 FROM reviews r WHERE r.booking_id=bk.id) AS reviewed
       FROM bookings bk JOIN shops s ON s.id=bk.shop_id JOIN barbers b ON b.id=bk.barber_id JOIN users bu ON bu.id=b.user_id
       WHERE bk.client_id=$1 ORDER BY bk.starts_at DESC LIMIT 100`, [u.id]);
  }

  /** Bookings for the signed-in barber's own schedule, or for a shop the user owns. */
  @Get('schedule')
  schedule(@CurrentUser() u: AuthUser) {
    return this.db.query(
      `SELECT bk.id, bk.barber_id, bk.shop_id, bk.starts_at, bk.ends_at, bk.status, bk.total_piasters, bk.payment_method,
              cu.name AS client_name, cu.phone AS client_phone, bu.name AS barber_name
       FROM bookings bk JOIN barbers b ON b.id=bk.barber_id JOIN users bu ON bu.id=b.user_id JOIN users cu ON cu.id=bk.client_id JOIN shops s ON s.id=bk.shop_id
       WHERE (b.user_id=$1 OR s.owner_id=$1) AND bk.status <> 'pending_payment' AND bk.starts_at > now() - interval '1 day' ORDER BY bk.starts_at LIMIT 200`, [u.id]);
  }

  /**
   * Cancel before the visit starts. An unpaid online booking just releases its slot. A paid online booking is refunded
   * automatically when cancelled at least REFUND_WINDOW_HOURS before the visit; later cancellations keep the payment.
   */
  @Patch(':id/cancel')
  async cancel(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const bk = await this.db.one('SELECT * FROM bookings WHERE id=$1', [id]);
    if (!bk) throw new NotFoundException();
    if (Number(bk.client_id) !== u.id && u.role !== 'admin') throw new ForbiddenException();
    if (!['booked', 'pending_payment'].includes(bk.status)) throw new BadRequestException('cannot_cancel');
    if (new Date(bk.starts_at).getTime() <= Date.now()) throw new BadRequestException('already_started');
    const refundable = new Date(bk.starts_at).getTime() - Date.now() >= REFUND_WINDOW_HOURS * 3600_000;
    const out = await this.db.tx(async (c) => {
      const r = (await c.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!['booked', 'pending_payment'].includes(r.status)) throw new BadRequestException('cannot_cancel');
      await releaseBooking(c, id);
      // a cancelled free visit gives the voucher back
      if (r.voucher_id) await c.query(`UPDATE vouchers SET status='available', used_on_booking_id=NULL WHERE id=$1`, [r.voucher_id]);
      let paid: any = null;
      if (r.payment_method === 'online' && r.status === 'booked') {
        paid = (await c.query(`SELECT * FROM payments WHERE booking_id=$1 AND status='paid' FOR UPDATE`, [id])).rows[0] ?? null;
        if (paid && refundable) await c.query('UPDATE payments SET needs_refund=true WHERE id=$1', [paid.id]);
      }
      return { booking: (await c.query('SELECT * FROM bookings WHERE id=$1', [id])).rows[0], paid };
    });
    let refund: 'issued' | 'pending' | 'none' = 'none';
    if (out.paid && refundable) {
      refund = 'pending'; // stays flagged for the admin if the provider call fails
      try {
        await this.pay.refund(out.paid.provider_ref, out.paid.amount_piasters);
        await this.db.query(`UPDATE payments SET status='refunded', needs_refund=false, refunded_at=now() WHERE id=$1`, [out.paid.id]);
        refund = 'issued';
      } catch { /* left as needs_refund */ }
    }
    return { ...out.booking, refund };
  }

  /** The payment page for an unpaid online booking, so the client can resume paying. */
  @Get(':id/payment')
  async payment(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    await expireHolds(this.db);
    const row = await this.db.one(
      `SELECT p.id, p.status, p.amount_piasters, p.payment_url, bk.status AS booking_status, bk.hold_expires_at
       FROM payments p JOIN bookings bk ON bk.id=p.booking_id WHERE p.booking_id=$1 AND bk.client_id=$2 ORDER BY p.id DESC LIMIT 1`, [id, u.id]);
    if (!row) throw new NotFoundException();
    return row;
  }

  /** The same barber and services again, with the next free times. */
  @Get(':id/rebook')
  async rebook(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    await expireHolds(this.db);
    const bk = await this.db.one(
      `SELECT bk.barber_id, bk.shop_id FROM bookings bk JOIN barbers b ON b.id=bk.barber_id JOIN shops s ON s.id=bk.shop_id
       WHERE bk.id=$1 AND bk.client_id=$2 AND b.status='active' AND s.status='active'`, [id, u.id]);
    if (!bk) throw new NotFoundException();
    const svc = await this.db.query(
      `SELECT s.id, s.duration_min FROM booking_services bs JOIN services s ON s.id=bs.service_id WHERE bs.booking_id=$1 AND s.active`, [id]);
    if (!svc.length) throw new BadRequestException('services_no_longer_available');
    const minutes = svc.reduce((a, s) => a + s.duration_min, 0);
    const nextSlots: string[] = [];
    for (let d = 0; d < 14 && nextSlots.length < 5; d++) {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(Date.now() + d * 86400000));
      for (const s of await slotsFor(this.db, Number(bk.barber_id), day, minutes)) if (nextSlots.length < 5) nextSlots.push(s);
    }
    return { barberId: Number(bk.barber_id), shopId: Number(bk.shop_id), serviceIds: svc.map((s) => Number(s.id)), durationMin: minutes, nextSlots };
  }

  /** Barber or shop owner moves a visit to in_service, completed or no_show. */
  @Patch(':id/status')
  async setStatus(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { status: string }) {
    const bk = await this.db.one(
      `SELECT bk.*, b.user_id AS barber_user, s.owner_id FROM bookings bk JOIN barbers b ON b.id=bk.barber_id JOIN shops s ON s.id=bk.shop_id WHERE bk.id=$1`, [id]);
    if (!bk) throw new NotFoundException();
    if (u.role !== 'admin' && Number(bk.barber_user) !== u.id && Number(bk.owner_id) !== u.id) throw new ForbiddenException();
    if (!(NEXT[bk.status] ?? []).includes(b?.status)) throw new BadRequestException('invalid_transition');
    const startsIn = new Date(bk.starts_at).getTime() - Date.now();
    if (b.status !== 'in_service' && startsIn > 0) throw new BadRequestException('visit_not_started_yet');
    // starting a visit days early would count as "on time" in KPIs, so it opens only shortly before the booked time
    if (b.status === 'in_service' && startsIn > START_EARLY_MIN * 60_000) throw new BadRequestException('visit_not_started_yet');
    const updated = await this.db.one(
      `UPDATE bookings SET status=$2, started_at = CASE WHEN $2='in_service' THEN now() ELSE started_at END WHERE id=$1 RETURNING *`, [id, b.status]);
    if (b.status === 'completed') await awardReferral(this.db, Number(bk.client_id));
    return updated;
  }

  /**
   * The client confirms a completed visit. Only confirmed, paid visits count toward loyalty,
   * so a barber cannot inflate a client's count alone. Free (voucher) visits never count.
   */
  @Patch(':id/confirm')
  async confirm(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.db.tx(async (c) => {
      const bk = (await c.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!bk) throw new NotFoundException();
      if (Number(bk.client_id) !== u.id) throw new ForbiddenException();
      if (bk.status !== 'completed') throw new BadRequestException('visit_not_completed');
      if (bk.client_confirmed_at) throw new ConflictException('already_confirmed');
      await c.query('UPDATE bookings SET client_confirmed_at = now() WHERE id=$1', [id]);

      const prog = (await c.query('SELECT enabled, visits_required, voucher_valid_days FROM loyalty_programs WHERE shop_id=$1', [bk.shop_id])).rows[0];
      const result: { counted: boolean; progress?: number; required?: number; voucherEarned?: boolean } = { counted: false };
      if (!prog?.enabled || bk.voucher_id) return { confirmed: true, loyalty: result };

      const acc = (await c.query(
        `INSERT INTO loyalty_accounts(client_id, shop_id, counted_visits, total_counted) VALUES ($1,$2,1,1)
         ON CONFLICT (client_id, shop_id) DO UPDATE SET counted_visits = loyalty_accounts.counted_visits + 1, total_counted = loyalty_accounts.total_counted + 1
         RETURNING counted_visits`, [u.id, bk.shop_id])).rows[0];
      result.counted = true;
      result.required = prog.visits_required;
      result.progress = acc.counted_visits;
      if (acc.counted_visits >= prog.visits_required) {
        await c.query(
          `INSERT INTO vouchers(client_id, shop_id, expires_at) VALUES ($1,$2, now() + make_interval(days => $3))`, [u.id, bk.shop_id, prog.voucher_valid_days]);
        await c.query('UPDATE loyalty_accounts SET counted_visits = 0, vouchers_earned = vouchers_earned + 1 WHERE client_id=$1 AND shop_id=$2', [u.id, bk.shop_id]);
        result.progress = 0;
        result.voucherEarned = true;
      }
      return { confirmed: true, loyalty: result };
    });
  }

  /** One review per completed visit, by the client who made the booking. */
  @Post(':id/review')
  async review(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { stars: number; comment?: string }) {
    if (!Number.isInteger(b?.stars) || b.stars < 1 || b.stars > 5) throw new BadRequestException('stars must be 1 to 5');
    const comment = text(b.comment, 1000, 'comment');
    return this.db.tx(async (c) => {
      const bk = (await c.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!bk) throw new NotFoundException();
      if (Number(bk.client_id) !== u.id) throw new ForbiddenException();
      if (bk.status !== 'completed') throw new BadRequestException('visit_not_completed');
      if ((await c.query('SELECT 1 FROM reviews WHERE booking_id=$1', [id])).rowCount) throw new ConflictException('already_reviewed');
      const r = (await c.query('INSERT INTO reviews(booking_id, barber_id, client_id, stars, comment) VALUES ($1,$2,$3,$4,$5) RETURNING *', [id, bk.barber_id, u.id, b.stars, comment])).rows[0];
      await c.query(
        `UPDATE barbers SET avg_rating = x.a, review_count = x.n FROM (SELECT round(avg(stars),2) a, count(*) n FROM reviews WHERE barber_id=$1 AND status='visible') x WHERE id=$1`, [bk.barber_id]);
      await c.query(
        `UPDATE shops SET avg_rating = x.a, review_count = x.n FROM (SELECT round(avg(r.stars),2) a, count(*) n FROM reviews r JOIN barbers b ON b.id=r.barber_id WHERE b.shop_id=$1 AND r.status='visible') x WHERE id=$1`, [bk.shop_id]);
      return r;
    });
  }
}
