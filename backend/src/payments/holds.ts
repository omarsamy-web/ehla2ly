import { PoolClient } from 'pg';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Db } from '../db/db.service';

export const HOLD_MINUTES = 15;
/** A client who cancels at least this many hours before the visit gets an online payment back. */
export const REFUND_WINDOW_HOURS = 2;

/** Frees the slot, fails the open payment and gives back the promo use. */
export async function releaseBooking(c: PoolClient, bookingId: number) {
  await c.query(`UPDATE bookings SET status='cancelled', hold_expires_at=NULL WHERE id=$1`, [bookingId]);
  await c.query(`UPDATE payments SET status='failed' WHERE booking_id=$1 AND status='pending'`, [bookingId]);
  await releasePromo(c, bookingId);
  // credit spent on this booking goes back to the client (once)
  await c.query(
    `INSERT INTO credit_ledger(user_id, amount_piasters, reason, booking_id)
     SELECT client_id, credit_piasters, 'returned', id FROM bookings WHERE id=$1 AND credit_piasters > 0 ON CONFLICT DO NOTHING`, [bookingId]);
}

export async function releasePromo(c: PoolClient, bookingId: number) {
  const r = await c.query('DELETE FROM promo_redemptions WHERE booking_id=$1 RETURNING promo_id', [bookingId]);
  if (r.rowCount) await c.query('UPDATE promo_codes SET used_count = used_count - 1 WHERE id=$1', [r.rows[0].promo_id]);
}

/** Read-only check first: the sweep (a write) runs only when this barber really has an expired hold. Used by public endpoints. */
export async function expireHoldsForBarber(db: Db, barberId: number) {
  const stale = await db.one(`SELECT 1 FROM bookings WHERE barber_id=$1 AND status='pending_payment' AND hold_expires_at < now() LIMIT 1`, [barberId]);
  if (stale) await expireHolds(db);
}

/** Cancels unpaid online bookings whose hold ran out. */
export async function expireHolds(db: Db) {
  await db.tx(async (c) => {
    const rows = (await c.query(`SELECT id FROM bookings WHERE status='pending_payment' AND hold_expires_at < now() FOR UPDATE SKIP LOCKED`)).rows;
    for (const r of rows) await releaseBooking(c, r.id);
  });
}

/** Validates a promo code for this client and shop and locks it. Returns the discount; call redeem() once the booking exists. */
export async function applyPromo(c: PoolClient, code: string, clientId: number, shopId: number, subtotal: number) {
  const p = (await c.query(
    `SELECT * FROM promo_codes WHERE code=upper($1) AND active AND (valid_from IS NULL OR valid_from <= now()) AND (valid_to IS NULL OR valid_to > now())
       AND (shop_id IS NULL OR shop_id=$2) FOR UPDATE`, [String(code).trim(), shopId])).rows[0];
  if (!p) throw new BadRequestException('invalid_promo');
  if ((await c.query('SELECT 1 FROM promo_redemptions WHERE promo_id=$1 AND client_id=$2', [p.id, clientId])).rowCount) throw new ConflictException('promo_already_used');
  if (p.max_uses !== null && p.used_count >= p.max_uses) throw new BadRequestException('promo_exhausted');
  const discount = p.kind === 'percent' ? Math.floor((subtotal * p.value) / 100) : Math.min(p.value, subtotal);
  return { discount, promoId: Number(p.id) };
}

export async function redeemPromo(c: PoolClient, promoId: number, clientId: number, bookingId: number) {
  await c.query('INSERT INTO promo_redemptions(promo_id, client_id, booking_id) VALUES ($1,$2,$3)', [promoId, clientId, bookingId]);
  await c.query('UPDATE promo_codes SET used_count = used_count + 1 WHERE id=$1', [promoId]);
}
