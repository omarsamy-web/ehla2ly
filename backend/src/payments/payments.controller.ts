import { BadRequestException, Body, Controller, Headers, Logger, NotFoundException, Param, Post, RawBodyRequest, Req, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { Db } from '../db/db.service';
import { releaseBooking } from './holds';

/** No default: when PAYMENT_WEBHOOK_SECRET is unset the webhook rejects every call. */
export function webhookSecret() {
  return process.env.PAYMENT_WEBHOOK_SECRET ?? '';
}

export function sign(rawBody: Buffer | string, secret = webhookSecret()) {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

@Controller('payments')
export class PaymentsController {
  private log = new Logger('Payments');
  constructor(private db: Db) {}

  /**
   * The provider calls this when a payment succeeds or fails. The body must be signed (HMAC-SHA256 of the raw
   * body, hex, in the x-signature header). Repeated deliveries are safe: only a pending payment changes.
   */
  @Post('webhook/:provider')
  async webhook(@Param('provider') provider: string, @Headers('x-signature') sig: string | undefined, @Req() req: RawBodyRequest<Request>,
    @Body() b: { providerRef: string; status: 'paid' | 'failed'; amountPiasters?: number }) {
    const secret = webhookSecret();
    if (!secret || !req.rawBody || !sig) throw new UnauthorizedException();
    const expected = Buffer.from(sign(req.rawBody, secret));
    const got = Buffer.from(String(sig));
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) throw new UnauthorizedException();
    if (!b?.providerRef || !['paid', 'failed'].includes(b.status)) throw new BadRequestException('providerRef and status required');

    return this.db.tx(async (c) => {
      const p = (await c.query('SELECT * FROM payments WHERE provider=$1 AND provider_ref=$2 FOR UPDATE', [provider, b.providerRef])).rows[0];
      if (!p) throw new NotFoundException();
      // An expired hold already failed this payment. If the money still arrives, record it and flag a refund
      // instead of ignoring it, otherwise the customer is charged for nothing.
      const late = p.status === 'failed' && b.status === 'paid';
      if (p.status !== 'pending' && !late) return { ok: true, duplicate: true };
      const bk = (await c.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [p.booking_id])).rows[0];

      if (b.status === 'failed') {
        await c.query(`UPDATE payments SET status='failed' WHERE id=$1`, [p.id]);
        if (bk.status === 'pending_payment') await releaseBooking(c, Number(bk.id));
        return { ok: true };
      }
      if (b.amountPiasters !== undefined && Number(b.amountPiasters) !== p.amount_piasters) {
        this.log.warn(`amount mismatch on payment ${p.id}: expected ${p.amount_piasters}, got ${b.amountPiasters}`);
        throw new BadRequestException('amount_mismatch');
      }
      if (bk.status === 'pending_payment' && !late) {
        await c.query(`UPDATE bookings SET status='booked', hold_expires_at=NULL WHERE id=$1`, [bk.id]);
        await c.query(`UPDATE payments SET status='paid', paid_at=now() WHERE id=$1`, [p.id]);
        return { ok: true, booking: 'confirmed' };
      }
      // paid after the hold expired or the booking was cancelled: keep the record and flag it for a refund
      await c.query(`UPDATE payments SET status='paid', paid_at=now(), needs_refund=true WHERE id=$1`, [p.id]);
      return { ok: true, booking: 'not_confirmed', needsRefund: true };
    });
  }
}
