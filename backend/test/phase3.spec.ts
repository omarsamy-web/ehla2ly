process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';

import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { normalizeEgyptPhone } from '../src/auth/phone';
import { ConsoleSms } from '../src/auth/sms';
import { Db } from '../src/db/db.service';
import { sign } from '../src/payments/payments.controller';
import { SandboxProvider } from '../src/payments/provider';

let app: INestApplication, sms: ConsoleSms, db: Db, provider: SandboxProvider;
const http = () => request(app.getHttpServer());
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const cairoDay = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + n * 86400000));

async function login(phone: string, name?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const code = /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];
  const r = await http().post('/auth/otp/verify').send({ phone, code, name }).expect(201);
  return { token: r.body.token as string, id: Number(r.body.user.id) };
}

/** Sends a provider webhook with a valid (or deliberately wrong) signature. */
function webhook(body: object, opts: { sig?: string | null } = {}) {
  const raw = JSON.stringify(body);
  const r = http().post('/payments/webhook/sandbox').set('Content-Type', 'application/json');
  if (opts.sig !== null) r.set('x-signature', opts.sig ?? sign(raw));
  return r.send(raw);
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication({ rawBody: true });
  await app.init();
  db = app.get(Db);
  sms = app.get(ConsoleSms);
  provider = app.get(SandboxProvider);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
});
afterAll(() => app.close());

describe('phase 3: payments, promos, payouts, favourites', () => {
  let owner: any, admin: any, barberU: any, client: any, client2: any, stranger: any;
  let shopId: number, barberId: number, serviceId: number, daySlots: string[];

  const book = (tok: string, slot: string, extra: object = {}) =>
    http().post('/bookings').set(auth(tok)).send({ barberId, serviceIds: [serviceId], startsAt: slot, ...extra });
  const freshSlots = async (day: number) =>
    (await http().get(`/barbers/${barberId}/availability?date=${cairoDay(day)}&serviceIds=${serviceId}`).expect(200)).body.slots as string[];

  it('setup', async () => {
    owner = await login('01011111111', 'Owner');
    admin = await login('01022222222', 'Admin');
    await db.query(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
    const shop = await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'صالون الشمس', lat: 30.05, lng: 31.23 }).expect(201);
    shopId = Number(shop.body.id);
    await http().patch(`/admin/shops/${shopId}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
    serviceId = Number((await http().post(`/shops/${shopId}/services`).set(auth(owner.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 20000 })).body.id);
    barberU = await login('01033333333', 'Hassan');
    barberId = Number((await http().post(`/shops/${shopId}/barbers`).set(auth(owner.token)).send({ phone: '01033333333' })).body.id);
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(owner.token)).send({ hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:45' })) }).expect(200);
    client = await login('01055555555', 'Mona');
    client2 = await login('01066666666', 'Karim');
    stranger = await login('01077777777', 'Stranger');
    daySlots = await freshSlots(2);
  });

  describe('online booking and the signed webhook', () => {
    let bookingId: number, ref: string, slot: string;
    it('an online booking holds the slot and returns a payment page', async () => {
      slot = daySlots[2];
      const r = await book(client.token, slot, { paymentMethod: 'online' }).expect(201);
      bookingId = Number(r.body.id);
      expect(r.body.status).toBe('pending_payment');
      expect(r.body.payment.amountPiasters).toBe(20000);
      expect(r.body.payment.paymentUrl).toMatch(/^https:\/\/sandbox\.invalid\/pay\/sbx_/);
      ref = r.body.payment.paymentUrl.split('/').pop();
      await book(client2.token, slot).expect(409); // slot is held
      expect(await freshSlots(2)).not.toContain(slot);
      const sched = await http().get('/bookings/schedule').set(auth(barberU.token)).expect(200);
      expect(sched.body.find((x: any) => Number(x.id) === bookingId)).toBeUndefined(); // unpaid holds stay off the barber's schedule
      await book(client.token, daySlots[40], { paymentMethod: 'bogus' }).expect(400);
    });

    it('rejects unsigned, wrongly signed and wrong-amount webhooks', async () => {
      await webhook({ providerRef: ref, status: 'paid' }, { sig: null }).expect(401);
      await webhook({ providerRef: ref, status: 'paid' }, { sig: 'deadbeef' }).expect(401);
      await webhook({ providerRef: ref, status: 'paid', amountPiasters: 100 }).expect(400);
      const still = await http().get(`/bookings/${bookingId}/payment`).set(auth(client.token)).expect(200);
      expect(still.body).toMatchObject({ status: 'pending', booking_status: 'pending_payment' });
      await http().get(`/bookings/${bookingId}/payment`).set(auth(client2.token)).expect(404);
    });

    it('a signed paid webhook confirms the booking, and a repeat changes nothing', async () => {
      const r = await webhook({ providerRef: ref, status: 'paid', amountPiasters: 20000 }).expect(201);
      expect(r.body).toMatchObject({ ok: true, booking: 'confirmed' });
      const again = await webhook({ providerRef: ref, status: 'paid', amountPiasters: 20000 }).expect(201);
      expect(again.body.duplicate).toBe(true);
      const mine = await http().get('/bookings/mine').set(auth(client.token)).expect(200);
      expect(mine.body.find((x: any) => Number(x.id) === bookingId).status).toBe('booked');
      const sched = await http().get('/bookings/schedule').set(auth(barberU.token)).expect(200);
      expect(sched.body.find((x: any) => Number(x.id) === bookingId)).toBeDefined();
    });

    it('a failed payment frees the slot', async () => {
      const slot2 = daySlots[6];
      const r = await book(client2.token, slot2, { paymentMethod: 'online' }).expect(201);
      const ref2 = r.body.payment.paymentUrl.split('/').pop();
      await webhook({ providerRef: ref2, status: 'failed' }).expect(201);
      expect(await freshSlots(2)).toContain(slot2);
      const b = (await http().get('/bookings/mine').set(auth(client2.token))).body.find((x: any) => Number(x.id) === Number(r.body.id));
      expect(b.status).toBe('cancelled');
    });

    it('an unpaid hold expires, and a late payment is flagged for refund and refunded by the admin', async () => {
      const slot3 = daySlots[8];
      const r = await book(client2.token, slot3, { paymentMethod: 'online' }).expect(201);
      const ref3 = r.body.payment.paymentUrl.split('/').pop();
      await db.query(`UPDATE bookings SET hold_expires_at = now() - interval '1 minute' WHERE id=$1`, [r.body.id]);
      expect(await freshSlots(2)).toContain(slot3); // looking at slots sweeps expired holds
      const late = await webhook({ providerRef: ref3, status: 'paid', amountPiasters: 20000 }).expect(201);
      expect(late.body).toMatchObject({ booking: 'not_confirmed', needsRefund: true });
      const list = await http().get('/admin/payments/needs-refund').set(auth(admin.token)).expect(200);
      expect(list.body).toHaveLength(1);
      await http().post(`/admin/payments/${list.body[0].id}/refund`).set(auth(client.token)).expect(403);
      await http().post(`/admin/payments/${list.body[0].id}/refund`).set(auth(admin.token)).expect(201);
      expect(provider.refunds).toContain(ref3);
      await http().post(`/admin/payments/${list.body[0].id}/refund`).set(auth(admin.token)).expect(400); // already refunded
      expect((await http().get('/admin/payments/needs-refund').set(auth(admin.token))).body).toHaveLength(0);
    });

    it('cancelling a paid booking early refunds it; cancelling late keeps the payment', async () => {
      const c = await http().patch(`/bookings/${bookingId}/cancel`).set(auth(client.token)).expect(200);
      expect(c.body).toMatchObject({ status: 'cancelled', refund: 'issued' });
      expect(provider.refunds).toContain(ref);
      expect((await db.one('SELECT status FROM payments WHERE booking_id=$1', [bookingId]))!.status).toBe('refunded');
      // a paid visit starting in one hour is inside the 2 hour window
      const soon = await db.one(
        `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, status, total_piasters, payment_method)
         VALUES ($1,$2,$3, now() + interval '1 hour', now() + interval '90 minutes', 'booked', 20000, 'online') RETURNING id`, [client.id, barberId, shopId]);
      await db.query(`INSERT INTO payments(booking_id, provider, amount_piasters, provider_ref, status, paid_at) VALUES ($1,'sandbox',20000,'sbx_late','paid',now())`, [soon!.id]);
      const late = await http().patch(`/bookings/${soon!.id}/cancel`).set(auth(client.token)).expect(200);
      expect(late.body.refund).toBe('none');
      expect((await db.one('SELECT status FROM payments WHERE booking_id=$1', [soon!.id]))!.status).toBe('paid');
    });
  });

  describe('promo codes', () => {
    let promoId: number;
    it('only the admin creates promos; bad values are refused', async () => {
      await http().post('/admin/promos').set(auth(owner.token)).send({ code: 'x', kind: 'percent', value: 10 }).expect(403);
      await http().post('/admin/promos').set(auth(admin.token)).send({ code: 'big', kind: 'percent', value: 150 }).expect(400);
      const r = await http().post('/admin/promos').set(auth(admin.token)).send({ code: 'welcome20', kind: 'percent', value: 20, maxUses: 1 }).expect(201);
      promoId = Number(r.body.id);
      expect(r.body.code).toBe('WELCOME20');
      await http().post('/admin/promos').set(auth(admin.token)).send({ code: 'WELCOME20', kind: 'percent', value: 5 }).expect(409);
    });

    it('applies a discount, enforces one use per client and the use limit, and returns the use on cancel', async () => {
      const slots = await freshSlots(3);
      const r = await book(client.token, slots[0], { promoCode: 'welcome20' }).expect(201);
      expect(r.body).toMatchObject({ total_piasters: 16000, discount_piasters: 4000, status: 'booked' });
      await book(client.token, slots[10], { promoCode: 'WELCOME20' }).expect(409); // same client
      await book(client2.token, slots[10], { promoCode: 'WELCOME20' }).expect(400); // limit of 1 reached
      await book(client2.token, slots[10], { promoCode: 'NOPE' }).expect(400);
      await http().patch(`/bookings/${r.body.id}/cancel`).set(auth(client.token)).expect(200);
      expect(Number((await db.one('SELECT used_count FROM promo_codes WHERE id=$1', [promoId]))!.used_count)).toBe(0);
      await book(client2.token, slots[10], { promoCode: 'WELCOME20' }).expect(201); // the use is available again
    });

    it('a fixed promo never goes below zero, and a voucher cannot be combined with a promo', async () => {
      await http().post('/admin/promos').set(auth(admin.token)).send({ code: 'BIG', kind: 'fixed', value: 999999 }).expect(201);
      const slots = await freshSlots(4);
      const r = await book(client.token, slots[0], { promoCode: 'BIG', paymentMethod: 'online' }).expect(201);
      expect(r.body.total_piasters).toBe(0);
      expect(r.body.status).toBe('booked'); // nothing to pay, so no payment hold
      expect(r.body.payment).toBeUndefined();
      await book(client2.token, slots[5], { promoCode: 'BIG', voucherId: 1 }).expect(400);
    });
  });

  describe('payouts and finance', () => {
    it('generates one payout per shop from online-paid completed visits, once', async () => {
      // two completed online visits in the period, and one cash visit that must be left out
      for (const [i, method] of [[1, 'online'], [2, 'online'], [3, 'cash']] as const) {
        const b = await db.one(
          `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, status, total_piasters, payment_method)
           VALUES ($1,$2,$3, now() - make_interval(hours => $4), now() - make_interval(hours => $4) + interval '30 minutes', 'completed', 20000, $5) RETURNING id`,
          [client2.id, barberId, shopId, 20 + i, method]);
        if (method === 'online') await db.query(`INSERT INTO payments(booking_id, provider, amount_piasters, provider_ref, status, paid_at) VALUES ($1,'sandbox',20000,$2,'paid',now())`, [b!.id, `sbx_p${i}`]);
      }
      const period = { periodStart: cairoDay(-3), periodEnd: cairoDay(0) };
      await http().post('/admin/payouts/generate').set(auth(owner.token)).send(period).expect(403);
      await http().post('/admin/payouts/generate').set(auth(admin.token)).send({ ...period, feePct: 150 }).expect(400);
      const g = await http().post('/admin/payouts/generate').set(auth(admin.token)).send({ ...period, feePct: 10 }).expect(201);
      expect(g.body.created).toHaveLength(1);
      expect(g.body.created[0]).toMatchObject({ gross_piasters: 40000, fee_piasters: 4000, net_piasters: 36000, status: 'pending' });
      const again = await http().post('/admin/payouts/generate').set(auth(admin.token)).send({ ...period, feePct: 10 }).expect(201);
      expect(again.body.created).toHaveLength(0); // nothing is paid out twice
    });

    it('shows payouts to the shop owner only, and marks them paid once', async () => {
      const mine = await http().get(`/shops/${shopId}/payouts`).set(auth(owner.token)).expect(200);
      expect(mine.body).toHaveLength(1);
      await http().get(`/shops/${shopId}/payouts`).set(auth(stranger.token)).expect(403);
      const id = mine.body[0].id;
      await http().patch(`/admin/payouts/${id}/paid`).set(auth(admin.token)).send({ reference: 'BANK-1' }).expect(200);
      await http().patch(`/admin/payouts/${id}/paid`).set(auth(admin.token)).send({}).expect(404);
    });

    it('the finance summary adds up', async () => {
      const f = await http().get(`/admin/finance?from=${cairoDay(-3)}&to=${cairoDay(0)}`).set(auth(admin.token)).expect(200);
      expect(f.body.payouts).toMatchObject({ fees: 4000, owed_pending: 0, paid_out: 36000 });
      expect(f.body.refunded.refunded).toBeGreaterThanOrEqual(40000); // the two refunds above
      expect(f.body.collected.collected).toBeGreaterThanOrEqual(40000);
      await http().get('/admin/finance').set(auth(client.token)).expect(403);
    });
  });

  describe('favourites and rebooking', () => {
    it('adds, lists and removes favourites', async () => {
      await http().post('/favourites').set(auth(client.token)).send({ kind: 'shop', targetId: shopId }).expect(201);
      await http().post('/favourites').set(auth(client.token)).send({ kind: 'shop', targetId: shopId }).expect(201); // repeat is harmless
      await http().post('/favourites').set(auth(client.token)).send({ kind: 'barber', targetId: barberId }).expect(201);
      await http().post('/favourites').set(auth(client.token)).send({ kind: 'barber', targetId: 99999 }).expect(404);
      await http().post('/favourites').set(auth(client.token)).send({ kind: 'cat', targetId: 1 }).expect(400);
      const l = await http().get('/favourites').set(auth(client.token)).expect(200);
      expect(l.body.shops).toHaveLength(1);
      expect(l.body.barbers[0].name).toBe('Hassan');
      await http().delete('/favourites').set(auth(client.token)).send({ kind: 'shop', targetId: shopId }).expect(200);
      expect((await http().get('/favourites').set(auth(client.token))).body.shops).toHaveLength(0);
      expect((await http().get('/favourites').set(auth(client2.token))).body.barbers).toHaveLength(0);
    });

    it('rebook suggests the same barber and services with the next free times', async () => {
      const slots = await freshSlots(5);
      const b = await book(client.token, slots[0]).expect(201);
      const r = await http().get(`/bookings/${b.body.id}/rebook`).set(auth(client.token)).expect(200);
      expect(r.body).toMatchObject({ barberId, shopId, serviceIds: [serviceId], durationMin: 30 });
      expect(r.body.nextSlots).toHaveLength(5);
      expect(r.body.nextSlots).not.toContain(slots[0]); // the slot just booked is taken
      await http().get(`/bookings/${b.body.id}/rebook`).set(auth(client2.token)).expect(404);
    });
  });
});
