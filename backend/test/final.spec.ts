process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';
process.env.ADMIN_PHONES = '01022222222, +201033333333';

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

async function login(phone: string, name?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const code = /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];
  const r = await http().post('/auth/otp/verify').send({ phone, code, name }).expect(201);
  return { token: r.body.token as string, id: Number(r.body.user.id), user: r.body.user };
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

describe('first admin', () => {
  it('numbers in ADMIN_PHONES become admin after signing in; others do not', async () => {
    const a = await login('01022222222', 'Boss');
    expect(a.user.role).toBe('admin');
    const b = await login('01033333333');
    expect(b.user.role).toBe('admin');
    const c = await login('01044444444');
    expect(c.user.role).toBe('client');
    await http().get('/admin/kpis').set(auth(a.token)).expect(200);
    await http().get('/admin/kpis').set(auth(c.token)).expect(403);
  });
});

describe('Cairo time in summer (UTC+3) and winter (UTC+2)', () => {
  let barberId: number, serviceId: number;
  it('working hours of 10:00 are 07:00Z in July and 08:00Z in January', async () => {
    const admin = await login('01022222222');
    const owner = await login('01011111111', 'Owner');
    const shop = await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'صالون', lat: 30, lng: 31 }).expect(201);
    await http().patch(`/admin/shops/${shop.body.id}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
    serviceId = Number((await http().post(`/shops/${shop.body.id}/services`).set(auth(owner.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 10000 })).body.id);
    barberId = Number((await http().post(`/shops/${shop.body.id}/barbers`).set(auth(owner.token)).send({ phone: '01055555555' })).body.id);
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(owner.token)).send({ hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '10:00', end: '12:00' })) }).expect(200);
    const year = new Date().getUTCFullYear() + 1;
    const summer = (await http().get(`/barbers/${barberId}/availability?date=${year}-07-15&serviceIds=${serviceId}`).expect(200)).body.slots;
    const winter = (await http().get(`/barbers/${barberId}/availability?date=${year}-01-15&serviceIds=${serviceId}`).expect(200)).body.slots;
    expect(summer[0]).toBe(`${year}-07-15T07:00:00.000Z`);
    expect(winter[0]).toBe(`${year}-01-15T08:00:00.000Z`);
    expect(summer).toHaveLength(7); // 10:00 to 12:00 with a 30 minute visit: 10:00, 10:15, ..., 11:30
    // and booking the first summer slot is accepted (inside working hours in Cairo time)
    const client = await login('01066666666', 'Mona');
    await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: summer[0] }).expect(201);
    await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: `${year}-07-15T06:45:00.000Z` }).expect(400); // 09:45 Cairo
  });
});

describe('input safety', () => {
  it('rejects malformed input with 400, not a server error', async () => {
    await http().post('/auth/otp/verify').send({}).expect(400);
    await http().post('/auth/otp/request').send({ phone: ['x'] }).expect(400);
    await http().get('/shops/nearby?lat=abc&lng=31').expect(400);
    await http().get('/shops/nearby').expect(400);
    await http().get('/shops/abc').expect(400);
    await http().get('/barbers/1/availability?date=2026-02-30x&serviceIds=1').expect(400);
    await http().post('/payments/webhook/sandbox').send({ providerRef: 'x', status: 'paid' }).expect(401); // unsigned
  });
});
