import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/guards';

const TZ = 'Africa/Cairo';
const NEXT: Record<string, string[]> = { booked: ['in_service', 'completed', 'no_show'], in_service: ['completed'] };

@Controller('bookings')
@UseGuards(AuthGuard)
export class BookingsController {
  constructor(private db: Db) {}

  @Post()
  async create(@CurrentUser() u: AuthUser, @Body() b: { barberId: number; serviceIds: number[]; startsAt: string; voucherId?: number }) {
    const start = new Date(b?.startsAt);
    if (!Number.isInteger(b?.barberId) || !Array.isArray(b?.serviceIds) || !b.serviceIds.length || isNaN(+start)) throw new BadRequestException('barberId, serviceIds, startsAt required');
    if (start.getTime() <= Date.now()) throw new BadRequestException('start_in_past');
    if (start.getUTCMinutes() % 15 || start.getUTCSeconds()) throw new BadRequestException('start_must_be_on_15_minute_grid');
    const ids = [...new Set(b.serviceIds)];

    try {
      return await this.db.tx(async (c) => {
        const barber = (await c.query(`SELECT id, shop_id, user_id FROM barbers WHERE id=$1 AND status='active'`, [b.barberId])).rows[0];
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
        if (b.voucherId !== undefined && b.voucherId !== null) {
          const v = (await c.query(
            `SELECT id FROM vouchers WHERE id=$1 AND client_id=$2 AND shop_id=$3 AND status='available' AND expires_at > now() FOR UPDATE`,
            [b.voucherId, u.id, barber.shop_id])).rows[0];
          if (!v) throw new BadRequestException('invalid_voucher');
          voucherId = Number(v.id);
          total = 0;
        }

        // the whole visit must sit inside one of the barber's working windows (Cairo local time)
        const fits = (await c.query(
          `SELECT 1 FROM working_hours wh, LATERAL (SELECT ($1::timestamptz AT TIME ZONE $4) AS ls) t
           WHERE wh.barber_id=$2 AND wh.weekday = extract(dow FROM t.ls)::int
             AND t.ls::time >= wh.start_time AND (t.ls + make_interval(mins => $3))::time <= wh.end_time
             AND (t.ls + make_interval(mins => $3))::date = t.ls::date LIMIT 1`,
          [start.toISOString(), b.barberId, minutes, TZ])).rows[0];
        if (!fits) throw new BadRequestException('outside_working_hours');

        const booking = (await c.query(
          `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, total_piasters, voucher_id)
           VALUES ($1,$2,$3,$4, $4::timestamptz + make_interval(mins => $5), $6, $7) RETURNING *`,
          [u.id, b.barberId, barber.shop_id, start.toISOString(), minutes, total, voucherId])).rows[0];
        if (voucherId) await c.query(`UPDATE vouchers SET status='used', used_on_booking_id=$2 WHERE id=$1`, [voucherId, booking.id]);
        for (const s of svc) await c.query('INSERT INTO booking_services(booking_id, service_id, price_piasters) VALUES ($1,$2,$3)', [booking.id, s.id, s.price_piasters]);
        return booking;
      });
    } catch (e: any) {
      if (e.code === '23P01') throw new ConflictException('slot_taken'); // exclusion constraint: overlapping booking
      throw e;
    }
  }

  @Get('mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.db.query(
      `SELECT bk.*, s.name_ar AS shop_name_ar, bu.name AS barber_name, EXISTS(SELECT 1 FROM reviews r WHERE r.booking_id=bk.id) AS reviewed
       FROM bookings bk JOIN shops s ON s.id=bk.shop_id JOIN barbers b ON b.id=bk.barber_id JOIN users bu ON bu.id=b.user_id
       WHERE bk.client_id=$1 ORDER BY bk.starts_at DESC LIMIT 100`, [u.id]);
  }

  /** Bookings for the signed-in barber's own schedule, or for a shop the user owns. */
  @Get('schedule')
  schedule(@CurrentUser() u: AuthUser) {
    return this.db.query(
      `SELECT bk.*, cu.name AS client_name, cu.phone AS client_phone, bu.name AS barber_name
       FROM bookings bk JOIN barbers b ON b.id=bk.barber_id JOIN users bu ON bu.id=b.user_id JOIN users cu ON cu.id=bk.client_id JOIN shops s ON s.id=bk.shop_id
       WHERE (b.user_id=$1 OR s.owner_id=$1) AND bk.starts_at > now() - interval '1 day' ORDER BY bk.starts_at LIMIT 200`, [u.id]);
  }

  @Patch(':id/cancel')
  async cancel(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const bk = await this.db.one('SELECT * FROM bookings WHERE id=$1', [id]);
    if (!bk) throw new NotFoundException();
    if (Number(bk.client_id) !== u.id && u.role !== 'admin') throw new ForbiddenException();
    if (bk.status !== 'booked') throw new BadRequestException('cannot_cancel');
    if (new Date(bk.starts_at).getTime() <= Date.now()) throw new BadRequestException('already_started');
    return this.db.tx(async (c) => {
      const r = (await c.query(`UPDATE bookings SET status='cancelled' WHERE id=$1 RETURNING *`, [id])).rows[0];
      // a cancelled free visit gives the voucher back
      if (r.voucher_id) await c.query(`UPDATE vouchers SET status='available', used_on_booking_id=NULL WHERE id=$1`, [r.voucher_id]);
      return r;
    });
  }

  /** Barber or shop owner moves a visit to in_service, completed or no_show. */
  @Patch(':id/status')
  async setStatus(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { status: string }) {
    const bk = await this.db.one(
      `SELECT bk.*, b.user_id AS barber_user, s.owner_id FROM bookings bk JOIN barbers b ON b.id=bk.barber_id JOIN shops s ON s.id=bk.shop_id WHERE bk.id=$1`, [id]);
    if (!bk) throw new NotFoundException();
    if (u.role !== 'admin' && Number(bk.barber_user) !== u.id && Number(bk.owner_id) !== u.id) throw new ForbiddenException();
    if (!(NEXT[bk.status] ?? []).includes(b?.status)) throw new BadRequestException('invalid_transition');
    if (b.status !== 'in_service' && new Date(bk.starts_at).getTime() > Date.now()) throw new BadRequestException('visit_not_started_yet');
    return this.db.one(
      `UPDATE bookings SET status=$2, started_at = CASE WHEN $2='in_service' THEN now() ELSE started_at END WHERE id=$1 RETURNING *`, [id, b.status]);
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
    return this.db.tx(async (c) => {
      const bk = (await c.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!bk) throw new NotFoundException();
      if (Number(bk.client_id) !== u.id) throw new ForbiddenException();
      if (bk.status !== 'completed') throw new BadRequestException('visit_not_completed');
      if ((await c.query('SELECT 1 FROM reviews WHERE booking_id=$1', [id])).rowCount) throw new ConflictException('already_reviewed');
      const r = (await c.query('INSERT INTO reviews(booking_id, barber_id, client_id, stars, comment) VALUES ($1,$2,$3,$4,$5) RETURNING *', [id, bk.barber_id, u.id, b.stars, b.comment ?? null])).rows[0];
      await c.query(
        `UPDATE barbers SET avg_rating = x.a, review_count = x.n FROM (SELECT round(avg(stars),2) a, count(*) n FROM reviews WHERE barber_id=$1 AND status='visible') x WHERE id=$1`, [bk.barber_id]);
      await c.query(
        `UPDATE shops SET avg_rating = x.a, review_count = x.n FROM (SELECT round(avg(r.stars),2) a, count(*) n FROM reviews r JOIN barbers b ON b.id=r.barber_id WHERE b.shop_id=$1 AND r.status='visible') x WHERE id=$1`, [bk.shop_id]);
      return r;
    });
  }
}
