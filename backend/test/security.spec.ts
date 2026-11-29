// Reproductions for the security audit findings. Each test failed on main@9d8db34 before its fix.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';

import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { normalizeEgyptPhone } from '../src/auth/phone';
import { ConsoleSms } from '../src/auth/sms';
import { configProblems } from '../src/config';
import { resetRateLimits } from '../src/common/rate-limit';
import { AllExceptionsFilter, securityHeaders } from '../src/common/http';
import { Db } from '../src/db/db.service';
import { SandboxProvider } from '../src/payments/provider';

let app: INestApplication, sms: ConsoleSms, db: Db, provider: SandboxProvider;
const http = () => request(app.getHttpServer());
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const cairoDay = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + n * 86400000));
const codeFor = (phone: string) => /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];

async function login(phone: string, name?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const r = await http().post('/auth/otp/verify').send({ phone, code: codeFor(phone), name }).expect(201);
  return { token: r.body.token as string, id: Number(r.body.user.id) };
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication({ rawBody: true });
  app.use(securityHeaders);
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();
  db = app.get(Db); sms = app.get(ConsoleSms); provider = app.get(SandboxProvider);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
});
afterAll(() => app.close());

describe('audit fixes', () => {
  let owner: any, admin: any, barberU: any, client: any, shopId: number, barberId: number, serviceId: number, slots: string[];

  it('setup', async () => {
    owner = await login('01011111111', 'Owner');
    admin = await login('01022222222', 'Admin');
    await db.query(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
    shopId = Number((await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'صالون', lat: 30.05, lng: 31.23 }).expect(201)).body.id);
    await http().patch(`/admin/shops/${shopId}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
    serviceId = Number((await http().post(`/shops/${shopId}/services`).set(auth(owner.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 20000 })).body.id);
    barberU = await login('01033333333', 'Hassan Barber');
    barberId = Number((await http().post(`/shops/${shopId}/barbers`).set(auth(owner.token)).send({ phone: '01033333333' })).body.id);
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(owner.token)).send({ hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:45' })) }).expect(200);
    client = await login('01055555555', 'Mona Ali Hassan');
    slots = (await http().get(`/barbers/${barberId}/availability?date=${cairoDay(3)}&serviceIds=${serviceId}`).expect(200)).body.slots;
  });

  it('SEC-01: parallel wrong guesses never get more than 5 comparisons', async () => {
    const phone = '01099999991';
    await http().post('/auth/otp/request').send({ phone }).expect(201);
    const right = codeFor(phone);
    const wrong = Array.from({ length: 60 }, (_, i) => String(100000 + i)).filter((c) => c !== right);
    const rs = await Promise.all(wrong.map((code) => http().post('/auth/otp/verify').send({ phone, code }))); // a real attacker sends these at once
    expect(rs.every((r) => r.status === 401)).toBe(true);
    const row = await db.one(`SELECT attempts FROM otp_codes WHERE phone=$1 ORDER BY id DESC LIMIT 1`, [normalizeEgyptPhone(phone)]);
    expect(row!.attempts).toBe(5);
    await http().post('/auth/otp/verify').send({ phone, code: right }).expect(401); // the code is burnt after 5 tries
  });

  it('SEC-01: one correct code signs in only once, even when sent twice at the same moment', async () => {
    const phone = '01099999992';
    await http().post('/auth/otp/request').send({ phone }).expect(201);
    const code = codeFor(phone);
    const rs = await Promise.all([1, 2, 3, 4].map(() => http().post('/auth/otp/verify').send({ phone, code })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it('SEC-02: the webhook rejects the old public default secret, and an unset secret rejects everything', async () => {
    const saved = process.env.PAYMENT_WEBHOOK_SECRET;
    delete process.env.PAYMENT_WEBHOOK_SECRET;
    try {
      const raw = JSON.stringify({ providerRef: 'x', status: 'paid' });
      const sig = createHmac('sha256', 'sandbox-secret').update(raw).digest('hex');
      await http().post('/payments/webhook/sandbox').set('Content-Type', 'application/json').set('x-signature', sig).send(raw).expect(401);
    } finally { process.env.PAYMENT_WEBHOOK_SECRET = saved; }
  });

  it('SEC-02/SEC-05: startup refuses missing, placeholder and short secrets', () => {
    const good = { DATABASE_URL: 'postgres://x', JWT_SECRET: 'a'.repeat(40), PAYMENT_WEBHOOK_SECRET: 'b'.repeat(40), NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example.eg', ALLOW_CONSOLE_SMS: '1' } as any;
    expect(configProblems(good)).toEqual([]);
    expect(configProblems({ ...good, JWT_SECRET: undefined })).toContain('JWT_SECRET is required');
    expect(configProblems({ ...good, JWT_SECRET: 'change-me' }).join()).toMatch(/JWT_SECRET is still a placeholder/);
    expect(configProblems({ ...good, PAYMENT_WEBHOOK_SECRET: 'short' }).join()).toMatch(/at least 32/);
    expect(configProblems({ ...good, PAYMENT_WEBHOOK_SECRET: undefined }).join()).toMatch(/PAYMENT_WEBHOOK_SECRET is required/);
    expect(configProblems({ ...good, CORS_ORIGINS: '' }).join()).toMatch(/CORS_ORIGINS/);
    expect(configProblems({ ...good, PLATFORM_FEE_PCT: '150' }).join()).toMatch(/PLATFORM_FEE_PCT/);
    // outside production a payment secret is optional (the webhook is then simply closed)
    expect(configProblems({ DATABASE_URL: 'x', JWT_SECRET: 'local-development-secret' } as any)).toEqual([]);
  });

  it('SEC-03: sign-in endpoints are limited per client IP', async () => {
    resetRateLimits(); const saved = process.env.RATE_LIMIT_OFF; delete process.env.RATE_LIMIT_OFF;
    try {
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) codes.push((await http().post('/auth/otp/request').send({ phone: `010777700${String(i).padStart(2, '0')}` })).status);
      expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
      expect(codes.slice(10)).toEqual([429, 429]);
      const logins: number[] = [];
      for (let i = 0; i < 32; i++) logins.push((await http().post('/auth/login').send({ phone: `0105555${String(1000 + i)}`, password: 'wrong-password' })).status);
      expect(logins.filter((s) => s === 429).length).toBeGreaterThan(0);
    } finally { process.env.RATE_LIMIT_OFF = saved; resetRateLimits(); }
  });

  it('PAY-01: parallel admin refunds reach the provider once', async () => {
    const bk = await db.one(
      `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, status, total_piasters, payment_method)
       VALUES ($1,$2,$3, now() + interval '2 days', now() + interval '2 days 30 minutes', 'booked', 20000, 'online') RETURNING id`, [client.id, barberId, shopId]);
    const p = await db.one(`INSERT INTO payments(booking_id, provider, amount_piasters, provider_ref, status, paid_at) VALUES ($1,'sandbox',20000,'sbx_race','paid',now()) RETURNING id`, [bk!.id]);
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => http().post(`/admin/payments/${p!.id}/refund`).set(auth(admin.token))));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(provider.refunds.filter((x) => x === 'sbx_race')).toHaveLength(1);
  });

  it('BIZ-01: one client cannot hold more than MAX_OPEN_BOOKINGS slots', async () => {
    const out: number[] = [];
    for (let i = 0; i < 7; i++) out.push((await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: slots[i * 2] })).status);
    expect(out.filter((s) => s === 201)).toHaveLength(5);
    expect(out.slice(5)).toEqual([409, 409]);
  });

  it('BIZ-01: parallel bookings cannot get past the cap either', async () => {
    const c2 = await login('01044444444', 'Karim');
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => http().post('/bookings').set(auth(c2.token)).send({ barberId, serviceIds: [serviceId], startsAt: slots[40 + i * 2] })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(5);
  });

  it('API-01: ids sent back as strings are accepted', async () => {
    const c3 = await login('01066666666', 'Sara');
    await http().post('/bookings').set(auth(c3.token)).send({ barberId: String(barberId), serviceIds: [String(serviceId)], startsAt: slots[80] }).expect(201);
  });

  it('BIZ-02: a visit cannot be started days early', async () => {
    const bk = await db.one(`SELECT id FROM bookings WHERE client_id=$1 AND status='booked' AND payment_method='cash' ORDER BY id LIMIT 1`, [client.id]);
    await http().patch(`/bookings/${bk!.id}/status`).set(auth(barberU.token)).send({ status: 'in_service' }).expect(400);
    await db.query(`UPDATE bookings SET starts_at = now() + interval '5 minutes', ends_at = now() + interval '35 minutes' WHERE id=$1`, [bk!.id]);
    await http().patch(`/bookings/${bk!.id}/status`).set(auth(barberU.token)).send({ status: 'in_service' }).expect(200);
  });

  it('AUTH-01: changing the password or signing out everywhere revokes old tokens', async () => {
    const reg = await http().post('/auth/register').send({ phone: '01012345670', password: 'first-password-1' }).expect(201);
    const old = reg.body.token;
    await http().get('/auth/me').set(auth(old)).expect(200);
    const ch = await http().post('/auth/password').set(auth(old)).send({ current: 'first-password-1', password: 'second-password-2' }).expect(201);
    await http().get('/auth/me').set(auth(old)).expect(401);
    await http().get('/auth/me').set(auth(ch.body.token)).expect(200);
    await http().post('/auth/logout-all').set(auth(ch.body.token)).expect(201);
    await http().get('/auth/me').set(auth(ch.body.token)).expect(401);
  });

  it('SEC-04/OPS-01: security headers, health and ready endpoints', async () => {
    const r = await http().get('/health').expect(200);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    await http().get('/ready').expect(200);
  });

  it('VAL-01: malformed ids answer 400, not 500', async () => {
    await http().get('/admin/kpis/progress?barberId=abc').set(auth(admin.token)).expect(400);
    await http().get('/barbers/99999999999999999999/reviews').expect(400);
  });

  it('DATA-01/02/03: public and schedule responses carry only what the screen needs', async () => {
    const shop = (await http().get(`/shops/${shopId}`).expect(200)).body;
    for (const k of ['owner_id', 'status', 'created_at']) expect(shop).not.toHaveProperty(k);
    expect(shop).toHaveProperty('name_ar');
    const sched = (await http().get('/bookings/schedule').set(auth(barberU.token)).expect(200)).body;
    expect(sched.length).toBeGreaterThan(0);
    for (const k of ['credit_piasters', 'hold_expires_at', 'voucher_id', 'promo_code_id', 'client_id']) expect(sched[0]).not.toHaveProperty(k);
    const done = await db.one(`SELECT id FROM bookings WHERE client_id=$1 AND status='in_service' ORDER BY id LIMIT 1`, [client.id]);
    await db.query(`UPDATE bookings SET status='completed' WHERE id=$1`, [done!.id]);
    await http().post(`/bookings/${done!.id}/review`).set(auth(client.token)).send({ stars: 5, comment: 'x'.repeat(5000) }).expect(400);
    await http().post(`/bookings/${done!.id}/review`).set(auth(client.token)).send({ stars: 5, comment: { a: 1 } }).expect(400);
    await http().post(`/bookings/${done!.id}/review`).set(auth(client.token)).send({ stars: 5, comment: 'ممتاز' }).expect(201);
    const reviews = (await http().get(`/barbers/${barberId}/reviews`).expect(200)).body;
    expect(reviews[0].client_name).toBe('Mona A.');
  });

  it('VAL-02: over-long names are refused', async () => {
    await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'ص'.repeat(500), lat: 30, lng: 31 }).expect(400);
    await http().post(`/shops/${shopId}/services`).set(auth(owner.token)).send({ nameAr: 'x'.repeat(500), durationMin: 30, pricePiasters: 100 }).expect(400);
  });
});

describe('phone verification', () => {
  it('a password sign-up starts unverified, booking can require verification, and an SMS code verifies the number', async () => {
    const reg = await http().post('/auth/register').send({ phone: '01012345671', password: 'some-password-1' }).expect(201);
    const t = reg.body.token;
    expect((await http().get('/auth/me').set(auth(t)).expect(200)).body.phone_verified).toBe(false);
    process.env.REQUIRE_PHONE_VERIFICATION = '1';
    try {
      const sl = (await http().get(`/barbers/${(await db.one('SELECT id FROM barbers LIMIT 1'))!.id}/availability?date=${cairoDay(5)}&serviceIds=${(await db.one('SELECT id FROM services LIMIT 1'))!.id}`).expect(200)).body.slots;
      const body = { barberId: Number((await db.one('SELECT id FROM barbers LIMIT 1'))!.id), serviceIds: [Number((await db.one('SELECT id FROM services LIMIT 1'))!.id)], startsAt: sl[0] };
      await http().post('/bookings').set(auth(t)).send(body).expect(403);
      await http().post('/auth/phone/request').set(auth(t)).expect(201);
      await http().post('/auth/phone/verify').set(auth(t)).send({ code: '000000' }).expect(401);
      await http().post('/auth/phone/verify').set(auth(t)).send({ code: codeFor('01012345671') }).expect(201);
      expect((await http().get('/auth/me').set(auth(t)).expect(200)).body.phone_verified).toBe(true);
      await http().post('/bookings').set(auth(t)).send(body).expect(201);
    } finally { delete process.env.REQUIRE_PHONE_VERIFICATION; }
  });
});
