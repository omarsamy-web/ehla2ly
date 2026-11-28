process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';
process.env.REFERRAL_CREDIT_PIASTERS = '5000';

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

let app: INestApplication, sms: ConsoleSms, db: Db;
const http = () => request(app.getHttpServer());
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const cairoDay = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + n * 86400000));

async function login(phone: string, name?: string, referralCode?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const code = /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];
  const r = await http().post('/auth/otp/verify').send({ phone, code, name, referralCode }).expect(201);
  return { token: r.body.token as string, id: Number(r.body.user.id) };
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication({ rawBody: true });
  await app.init();
  db = app.get(Db);
  sms = app.get(ConsoleSms);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
});
afterAll(() => app.close());

describe('phase 4: growth', () => {
  let ownerA: any, ownerB: any, admin: any, barberU: any, stranger: any;
  let shopA: number, shopB: number, barberId: number, serviceId: number, cheapId: number;

  async function openShop(owner: any, nameAr: string, lat: number, lng: number, city: string) {
    const s = await http().post('/shops').set(auth(owner.token)).send({ nameAr, lat, lng, city }).expect(201);
    await http().patch(`/admin/shops/${s.body.id}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
    return Number(s.body.id);
  }
  const nearby = async (q = '') => (await http().get(`/shops/nearby?lat=30.05&lng=31.23&radiusKm=20${q}`).expect(200)).body as any[];

  it('setup', async () => {
    admin = await login('01022222222', 'Admin');
    await db.query(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
    ownerA = await login('01011111111', 'Owner A');
    ownerB = await login('01012121212', 'Owner B');
    stranger = await login('01077777777', 'Stranger');
    shopA = await openShop(ownerA, 'صالون أ', 30.05, 31.23, 'Cairo');
    shopB = await openShop(ownerB, 'صالون ب', 30.08, 31.26, 'Giza');
    serviceId = Number((await http().post(`/shops/${shopA}/services`).set(auth(ownerA.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 20000 })).body.id);
    cheapId = Number((await http().post(`/shops/${shopA}/services`).set(auth(ownerA.token)).send({ nameAr: 'تهذيب', durationMin: 15, pricePiasters: 2000 })).body.id);
    barberU = await login('01033333333', 'Hassan');
    barberId = Number((await http().post(`/shops/${shopA}/barbers`).set(auth(ownerA.token)).send({ phone: '01033333333' }).expect(201)).body.id);
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(ownerA.token)).send({ hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:45' })) }).expect(200);
  });

  describe('city filter and featured listings', () => {
    it('lists by distance, and filters by city', async () => {
      expect((await nearby()).map((s) => Number(s.id))).toEqual([shopA, shopB]);
      expect((await nearby('&city=Giza')).map((s) => Number(s.id))).toEqual([shopB]);
      expect((await nearby('&city=Cairo')).map((s) => Number(s.id))).toEqual([shopA]);
    });

    it('a featured shop lists first, unless sorting by distance; only the admin can feature', async () => {
      await http().patch(`/admin/shops/${shopB}/featured`).set(auth(ownerB.token)).send({ days: 7 }).expect(403);
      await http().patch(`/admin/shops/${shopB}/featured`).set(auth(admin.token)).send({ days: -1 }).expect(400);
      await http().patch(`/admin/shops/${shopB}/featured`).set(auth(admin.token)).send({ days: 7 }).expect(200);
      const l = await nearby();
      expect(l.map((s) => Number(s.id))).toEqual([shopB, shopA]);
      expect(l.map((s) => s.featured)).toEqual([true, false]);
      expect((await nearby('&sort=distance')).map((s) => Number(s.id))).toEqual([shopA, shopB]);
      await http().patch(`/admin/shops/${shopB}/featured`).set(auth(admin.token)).send({ days: 0 }).expect(200);
      expect((await nearby()).map((s) => Number(s.id))).toEqual([shopA, shopB]);
    });
  });

  describe('subscription plans', () => {
    let planId: number;
    it('only the admin manages plans; codes are unique', async () => {
      const body = { code: 'Pro', nameAr: 'احترافي', pricePiasters: 50000, maxBarbers: 1, featuredIncluded: true };
      await http().post('/admin/subscription-plans').set(auth(ownerA.token)).send(body).expect(403);
      const r = await http().post('/admin/subscription-plans').set(auth(admin.token)).send(body).expect(201);
      planId = Number(r.body.id);
      expect(r.body.code).toBe('pro');
      await http().post('/admin/subscription-plans').set(auth(admin.token)).send(body).expect(409);
      expect((await http().get('/subscription-plans').expect(200)).body).toHaveLength(1);
    });

    it('a shop with no plan is not limited, a plan with a limit blocks extra barbers', async () => {
      // with no plan, a second barber is fine
      await http().post(`/shops/${shopA}/barbers`).set(auth(ownerA.token)).send({ phone: '01044444444' }).expect(201);
      await http().post('/admin/shops/' + shopA + '/subscription').set(auth(ownerA.token)).send({ planId, months: 1 }).expect(403);
      await http().post('/admin/shops/' + shopA + '/subscription').set(auth(admin.token)).send({ planId, months: 0 }).expect(400);
      const s1 = await http().post('/admin/shops/' + shopA + '/subscription').set(auth(admin.token)).send({ planId, months: 1, paidReference: 'CASH-1' }).expect(201);
      await http().post(`/shops/${shopA}/barbers`).set(auth(ownerA.token)).send({ phone: '01055555555' }).expect(403); // already over the limit of 1
      // a second subscription starts when the first ends
      const s2 = await http().post('/admin/shops/' + shopA + '/subscription').set(auth(admin.token)).send({ planId, months: 1 }).expect(201);
      expect(new Date(s2.body.starts_at).getTime()).toBe(new Date(s1.body.ends_at).getTime());
    });

    it('the owner sees the subscription, strangers do not', async () => {
      const r = await http().get(`/shops/${shopA}/subscription`).set(auth(ownerA.token)).expect(200);
      expect(r.body.current).toMatchObject({ code: 'pro', max_barbers: 1, featured_included: true });
      expect(r.body.activeBarbers).toBe(2);
      await http().get(`/shops/${shopA}/subscription`).set(auth(stranger.token)).expect(403);
      expect((await http().get(`/shops/${shopB}/subscription`).set(auth(ownerB.token)).expect(200)).body.current).toBeNull();
    });

    it('a plan that includes featuring makes the shop featured, even when it is farther', async () => {
      const l = await nearby('&sort=distance');
      expect(l.find((s) => Number(s.id) === shopA).featured).toBe(true);
      expect(l.find((s) => Number(s.id) === shopB).featured).toBe(false);
    });
  });

  describe('referrals and credit', () => {
    let referrer: any, friend: any, code: string, slotsA: string[];
    const book = (tok: string, slot: string, extra: object = {}, svc = serviceId) =>
      http().post('/bookings').set(auth(tok)).send({ barberId, serviceIds: [svc], startsAt: slot, ...extra });
    const balance = async (tok: string) => (await http().get('/credits/me').set(auth(tok)).expect(200)).body.balancePiasters as number;

    it('gives each user a stable referral code', async () => {
      referrer = await login('01066666666', 'Referrer');
      const r = await http().get('/referrals/me').set(auth(referrer.token)).expect(200);
      code = r.body.code;
      expect(code).toMatch(/^[A-Z2-9]{8}$/);
      expect(r.body).toMatchObject({ joined: 0, rewarded: 0, creditPerReferralPiasters: 5000 });
      expect((await http().get('/referrals/me').set(auth(referrer.token))).body.code).toBe(code);
    });

    it('only a brand-new account can use a code; unknown codes and self use are ignored', async () => {
      await login('01099999999', 'Nobody', 'ZZZZZZZZ'); // unknown code, signup still works
      expect(Number((await db.one('SELECT count(*) n FROM referrals'))!.n)).toBe(0);
      await login('01066666666', 'Referrer', code); // existing account, own code
      expect(Number((await db.one('SELECT count(*) n FROM referrals'))!.n)).toBe(0);
      await login('01088888888', 'Late', code).then(async () => {
        await login('01088888888', 'Late', code); // second login is not a signup
      });
      expect(Number((await db.one('SELECT count(*) n FROM referrals'))!.n)).toBe(1);
      await db.query('DELETE FROM referrals'); // keep the next step clean
      friend = await login('01010101010', 'Friend', code.toLowerCase()); // codes are not case sensitive
      const r = await http().get('/referrals/me').set(auth(referrer.token)).expect(200);
      expect(r.body).toMatchObject({ joined: 1, rewarded: 0 });
      expect(await balance(friend.token)).toBe(0);
    });

    it('both get credit when the friend first completes a visit, once only', async () => {
      const mk = async () => Number((await db.one(
        `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, status, total_piasters)
         VALUES ($1,$2,$3, now() - interval '3 hours', now() - interval '2.5 hours', 'booked', 20000) RETURNING id`, [friend.id, barberId, shopA]))!.id);
      const first = await mk();
      await http().patch(`/bookings/${first}/status`).set(auth(barberU.token)).send({ status: 'completed' }).expect(200);
      expect(await balance(friend.token)).toBe(5000);
      expect(await balance(referrer.token)).toBe(5000);
      const second = await mk();
      await http().patch(`/bookings/${second}/status`).set(auth(barberU.token)).send({ status: 'completed' }).expect(200);
      expect(await balance(friend.token)).toBe(5000); // no second reward
      expect((await http().get('/referrals/me').set(auth(referrer.token))).body).toMatchObject({ joined: 1, rewarded: 1 });
    });

    it('credit lowers the price only when asked, and is returned on cancel', async () => {
      slotsA = (await http().get(`/barbers/${barberId}/availability?date=${cairoDay(2)}&serviceIds=${serviceId}`).expect(200)).body.slots;
      const plain = await book(friend.token, slotsA[0]).expect(201);
      expect(plain.body.total_piasters).toBe(20000);
      const withCredit = await book(friend.token, slotsA[4], { useCredits: true }).expect(201);
      expect(withCredit.body).toMatchObject({ total_piasters: 15000, credit_piasters: 5000 });
      expect(await balance(friend.token)).toBe(0);
      const c = await http().patch(`/bookings/${withCredit.body.id}/cancel`).set(auth(friend.token)).expect(200);
      expect(c.body.status).toBe('cancelled');
      expect(await balance(friend.token)).toBe(5000);
    });

    it('credit cannot exceed the price, and it is spent only once at a time', async () => {
      const cheapSlots = (await http().get(`/barbers/${barberId}/availability?date=${cairoDay(3)}&serviceIds=${cheapId}`).expect(200)).body.slots;
      const r = await book(friend.token, cheapSlots[0], { useCredits: true }, cheapId).expect(201);
      expect(r.body).toMatchObject({ total_piasters: 0, credit_piasters: 2000, status: 'booked' }); // fully covered, nothing to pay
      expect(await balance(friend.token)).toBe(3000);
      // two simultaneous bookings cannot both spend the same 3000
      const [x, y] = await Promise.all([
        book(friend.token, slotsA[10], { useCredits: true }),
        book(friend.token, slotsA[20], { useCredits: true }),
      ]);
      expect([x.status, y.status]).toEqual([201, 201]);
      expect(x.body.credit_piasters + y.body.credit_piasters).toBe(3000);
      expect(await balance(friend.token)).toBe(0);
      expect(Number((await db.one('SELECT min(b) m FROM (SELECT sum(amount_piasters) OVER (ORDER BY id) b FROM credit_ledger WHERE user_id=$1) x', [friend.id]))!.m)).toBeGreaterThanOrEqual(0);
    });

    it('with an online booking only the remainder is charged, and an expired hold returns the credit', async () => {
      const bonus = await db.one(`INSERT INTO credit_ledger(user_id, amount_piasters, reason) VALUES ($1, 5000, 'admin_adjustment') RETURNING id`, [friend.id]);
      expect(bonus).toBeTruthy();
      const slots = (await http().get(`/barbers/${barberId}/availability?date=${cairoDay(4)}&serviceIds=${serviceId}`).expect(200)).body.slots;
      const r = await book(friend.token, slots[0], { useCredits: true, paymentMethod: 'online' }).expect(201);
      expect(r.body.payment.amountPiasters).toBe(15000);
      expect(await balance(friend.token)).toBe(0);
      await db.query(`UPDATE bookings SET hold_expires_at = now() - interval '1 minute' WHERE id=$1`, [r.body.id]);
      await http().get(`/barbers/${barberId}/availability?date=${cairoDay(4)}&serviceIds=${serviceId}`).expect(200); // sweeps expired holds
      expect(await balance(friend.token)).toBe(5000);
      void sign; // webhook signing is covered in the payments tests
    });
  });
});
