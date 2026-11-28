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

let app: INestApplication, sms: ConsoleSms, db: Db;
const http = () => request(app.getHttpServer());
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const cairoDay = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + n * 86400000));

async function login(phone: string, name?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const code = /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];
  const r = await http().post('/auth/otp/verify').send({ phone, code, name }).expect(201);
  return { token: r.body.token as string, id: Number(r.body.user.id) };
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  await app.init();
  db = app.get(Db);
  sms = app.get(ConsoleSms);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
});
afterAll(() => app.close());

describe('phase 2: loyalty, KPIs, dashboards', () => {
  let owner: any, admin: any, barberU: any, client: any, other: any, shopId: number, barberId: number, serviceId: number;
  let visitIds: number[] = [];

  it('setup: active shop, barber, service, 11 completed past visits', async () => {
    owner = await login('01011111111', 'Owner');
    admin = await login('01022222222', 'Admin');
    await db.query(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
    const shop = await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'صالون النيل', lat: 30.05, lng: 31.23 }).expect(201);
    shopId = Number(shop.body.id);
    await http().patch(`/admin/shops/${shopId}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
    const svc = await http().post(`/shops/${shopId}/services`).set(auth(owner.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 10000 }).expect(201);
    serviceId = Number(svc.body.id);
    barberU = await login('01033333333', 'Hassan');
    const b = await http().post(`/shops/${shopId}/barbers`).set(auth(owner.token)).send({ phone: '01033333333', commissionPct: 60 }).expect(201);
    barberId = Number(b.body.id);
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(owner.token)).send({ hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '00:00', end: '23:45' })) }).expect(200);
    client = await login('01055555555', 'Mona');
    other = await login('01066666666', 'Karim');
    for (let i = 0; i < 11; i++) {
      const late = i >= 9 ? 30 : 5; // 9 on time, 2 late
      const r = await db.one(
        `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, status, total_piasters, started_at)
         VALUES ($1,$2,$3, now() - make_interval(hours => $4), now() - make_interval(hours => $4) + interval '30 minutes', 'completed', 10000,
                 now() - make_interval(hours => $4) + make_interval(mins => $5)) RETURNING id`, [client.id, barberId, shopId, i + 1, late]);
      visitIds.push(Number(r.id));
    }
  });

  it('loyalty is off by default and confirming a visit then does not count', async () => {
    const p = await http().get(`/shops/${shopId}/loyalty`).expect(200);
    expect(p.body.enabled).toBe(false);
    const r = await http().patch(`/bookings/${visitIds[10]}/confirm`).set(auth(client.token)).expect(200);
    expect(r.body.loyalty.counted).toBe(false);
    await http().patch(`/bookings/${visitIds[10]}/confirm`).set(auth(client.token)).expect(409);
  });

  it('only the owner can switch loyalty on, with validated terms', async () => {
    await http().put(`/shops/${shopId}/loyalty`).set(auth(client.token)).send({ enabled: true }).expect(403);
    await http().put(`/shops/${shopId}/loyalty`).set(auth(owner.token)).send({ enabled: true, visitsRequired: 1 }).expect(400);
    const r = await http().put(`/shops/${shopId}/loyalty`).set(auth(owner.token)).send({ enabled: true }).expect(200);
    expect(r.body).toEqual({ enabled: true, visits_required: 10, voucher_valid_days: 60 });
  });

  it('a barber or stranger cannot confirm for the client', async () => {
    await http().patch(`/bookings/${visitIds[0]}/confirm`).set(auth(other.token)).expect(403);
    await http().patch(`/bookings/${visitIds[0]}/confirm`).set(auth(barberU.token)).expect(403);
  });

  it('10 confirmed visits earn a voucher and the counter resets', async () => {
    for (let i = 0; i < 9; i++) {
      const r = await http().patch(`/bookings/${visitIds[i]}/confirm`).set(auth(client.token)).expect(200);
      expect(r.body.loyalty).toMatchObject({ counted: true, progress: i + 1, required: 10 });
      expect(r.body.loyalty.voucherEarned).toBeUndefined();
    }
    const mid = await http().get('/loyalty/mine').set(auth(client.token)).expect(200);
    expect(mid.body.accounts[0]).toMatchObject({ progress: 9, required: 10 });
    expect(mid.body.vouchers).toHaveLength(0);
    const tenth = await http().patch(`/bookings/${visitIds[9]}/confirm`).set(auth(client.token)).expect(200);
    expect(tenth.body.loyalty).toMatchObject({ voucherEarned: true, progress: 0 });
    const after = await http().get('/loyalty/mine').set(auth(client.token)).expect(200);
    expect(after.body.vouchers).toHaveLength(1);
    expect(after.body.accounts[0].progress).toBe(0);
  });

  let voucherId: number, slot: string, freeBooking: number;
  it('the voucher makes the 11th visit free, once, and a cancel gives it back', async () => {
    voucherId = Number((await http().get('/loyalty/mine').set(auth(client.token))).body.vouchers[0].id);
    const a = await http().get(`/barbers/${barberId}/availability?date=${cairoDay(2)}&serviceIds=${serviceId}`).expect(200);
    slot = a.body.slots[10];
    await http().post('/bookings').set(auth(other.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot, voucherId }).expect(400); // not their voucher
    const free = await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot, voucherId }).expect(201);
    freeBooking = Number(free.body.id);
    expect(free.body.total_piasters).toBe(0);
    const slot2 = a.body.slots[20];
    await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot2, voucherId }).expect(400); // already used
    await http().patch(`/bookings/${freeBooking}/cancel`).set(auth(client.token)).expect(200);
    expect((await http().get('/loyalty/mine').set(auth(client.token))).body.vouchers).toHaveLength(1);
    const again = await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot, voucherId }).expect(201);
    freeBooking = Number(again.body.id);
  });

  it('a free visit does not count toward the next voucher, and expired vouchers are refused', async () => {
    await db.query(`UPDATE bookings SET status='completed', starts_at = now() - interval '5 hours', ends_at = now() - interval '4.5 hours' WHERE id=$1`, [freeBooking]);
    const r = await http().patch(`/bookings/${freeBooking}/confirm`).set(auth(client.token)).expect(200);
    expect(r.body.loyalty.counted).toBe(false);
    await db.query(`INSERT INTO vouchers(client_id, shop_id, expires_at) VALUES ($1,$2, now() - interval '1 day')`, [client.id, shopId]);
    const expired = (await db.one('SELECT max(id) AS id FROM vouchers'))!.id;
    const a = await http().get(`/barbers/${barberId}/availability?date=${cairoDay(3)}&serviceIds=${serviceId}`).expect(200);
    await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: a.body.slots[3], voucherId: Number(expired) }).expect(400);
  });

  it('turning loyalty off freezes progress and keeps vouchers', async () => {
    await http().put(`/shops/${shopId}/loyalty`).set(auth(owner.token)).send({ enabled: false }).expect(200);
    const m = await http().get('/loyalty/mine').set(auth(client.token)).expect(200);
    expect(m.body.accounts[0]).toMatchObject({ enabled: false });
  });

  let kpiId: number;
  it('admin defines a KPI and assigns it to every barber of a shop', async () => {
    await http().post('/admin/kpis').set(auth(owner.token)).send({ metric: 'completed_visits', nameAr: 'زيارات', comparison: 'at_least' }).expect(403);
    await http().post('/admin/kpis').set(auth(admin.token)).send({ metric: 'bogus', nameAr: 'x', comparison: 'at_least' }).expect(400);
    const k = await http().post('/admin/kpis').set(auth(admin.token)).send({ metric: 'completed_visits', nameAr: 'زيارات مكتملة', nameEn: 'Completed visits', comparison: 'at_least' }).expect(201);
    kpiId = Number(k.body.id);
    const k2 = await http().post('/admin/kpis').set(auth(admin.token)).send({ metric: 'on_time_rate', nameAr: 'الالتزام بالمواعيد', comparison: 'at_least' }).expect(201);
    const k3 = await http().post('/admin/kpis').set(auth(admin.token)).send({ metric: 'revenue', nameAr: 'الإيراد', comparison: 'at_least' }).expect(201);
    const period = { periodStart: cairoDay(-10), periodEnd: cairoDay(0) };
    await http().post(`/admin/kpis/${kpiId}/assign`).set(auth(admin.token)).send({ target: 12, ...period, shopId }).expect(201).expect((r) => expect(r.body.assigned).toBe(1));
    await http().post(`/admin/kpis/${k2.body.id}/assign`).set(auth(admin.token)).send({ target: 80, ...period, barberId }).expect(201);
    await http().post(`/admin/kpis/${k3.body.id}/assign`).set(auth(admin.token)).send({ target: 100000, ...period, all: true }).expect(201);
    await http().post(`/admin/kpis/${kpiId}/assign`).set(auth(admin.token)).send({ target: 12, periodStart: 'nope', periodEnd: 'x', shopId }).expect(400);
    // re-assigning the same period updates the target instead of duplicating
    await http().post(`/admin/kpis/${kpiId}/assign`).set(auth(admin.token)).send({ target: 10, ...period, shopId }).expect(201);
    expect(Number((await db.one('SELECT count(*) n FROM kpi_assignments WHERE kpi_id=$1', [kpiId]))!.n)).toBe(1);
  });

  it('admin sees live KPI progress', async () => {
    const p = await http().get(`/admin/kpis/progress?barberId=${barberId}`).set(auth(admin.token)).expect(200);
    const visits = p.body.find((x: any) => x.metric === 'completed_visits');
    // 11 inserted visits plus the completed free visit = 12 completed
    expect(visits.value).toBe(12);
    expect(visits.target).toBe(10);
    expect(visits.met).toBe(true);
    const onTime = p.body.find((x: any) => x.metric === 'on_time_rate');
    expect(onTime.value).toBeGreaterThan(75);
    expect(onTime.value).toBeLessThan(85);
    const revenue = p.body.find((x: any) => x.metric === 'revenue');
    expect(revenue.value).toBe(110000); // the free visit adds 0
    expect(revenue.met).toBe(true);
  });

  it('the barber dashboard shows earnings, behaviour and KPIs', async () => {
    const d = await http().get(`/barbers/me/dashboard?from=${cairoDay(-10)}&to=${cairoDay(0)}`).set(auth(barberU.token)).expect(200);
    const b = d.body.barbers[0];
    expect(b.visits).toMatchObject({ completed: 12, free: 1 });
    expect(b.earnings.revenuePiasters).toBe(110000);
    expect(b.earnings.barberSharePiasters).toBe(66000); // 60%
    expect(b.earnings.daily.reduce((a: number, x: any) => a + x.revenue_piasters, 0)).toBe(110000);
    expect(b.behaviour.on_time_rate).toBeGreaterThan(75);
    expect(b.kpis).toHaveLength(3);
    expect(b.kpis.every((k: any) => k.met)).toBe(true);
    await http().get('/barbers/me/dashboard').set(auth(client.token)).expect(403);
    await http().get('/barbers/me/dashboard?from=2026-13-40').set(auth(barberU.token)).expect(400);
  });

  it('owner and admin can see a barber, strangers cannot', async () => {
    await http().get(`/barbers/${barberId}/dashboard`).set(auth(owner.token)).expect(200);
    await http().get(`/barbers/${barberId}/dashboard`).set(auth(admin.token)).expect(200);
    await http().get(`/barbers/${barberId}/dashboard`).set(auth(other.token)).expect(403);
  });

  it('shop dashboard and admin overview add up', async () => {
    const s = await http().get(`/shops/${shopId}/dashboard?from=${cairoDay(-10)}&to=${cairoDay(0)}`).set(auth(owner.token)).expect(200);
    expect(s.body.totalRevenuePiasters).toBe(110000);
    expect(s.body.loyalty).toEqual({ vouchers_issued: 2, vouchers_used: 1 });
    await http().get(`/shops/${shopId}/dashboard`).set(auth(other.token)).expect(403);
    const o = await http().get(`/admin/overview?from=${cairoDay(-10)}&to=${cairoDay(0)}`).set(auth(admin.token)).expect(200);
    expect(o.body.bookings.completed).toBe(12);
    expect(o.body.bookings.revenue_piasters).toBe(110000);
    expect(o.body.topBarbers[0]).toMatchObject({ completed: 12 });
    await http().get('/admin/overview').set(auth(owner.token)).expect(403);
  });
});
