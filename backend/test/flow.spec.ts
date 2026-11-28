process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';

import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { ConsoleSms } from '../src/auth/sms';
import { Db } from '../src/db/db.service';
import { normalizeEgyptPhone } from '../src/auth/phone';

let app: INestApplication, sms: ConsoleSms, db: Db;
const http = () => request(app.getHttpServer());

async function login(phone: string, name?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const code = /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];
  const r = await http().post('/auth/otp/verify').send({ phone, code, name }).expect(201);
  return { token: r.body.token as string, id: Number(r.body.user.id) };
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

// Cairo-local date N days ahead, plus the UTC instant for 12:00 and 12:15 Cairo (UTC+2 in winter, +3 in summer)
function cairoDay(n: number) {
  const d = new Date(Date.now() + n * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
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

describe('phone numbers', () => {
  it('normalizes Egyptian mobiles and rejects others', () => {
    expect(normalizeEgyptPhone('01012345678')).toBe('+201012345678');
    expect(normalizeEgyptPhone('+20 111 234 5678')).toBe('+201112345678');
    expect(normalizeEgyptPhone('201512345678')).toBe('+201512345678');
    expect(normalizeEgyptPhone('01312345678')).toBeNull();
    expect(normalizeEgyptPhone('0101234')).toBeNull();
  });
});

describe('booking flow', () => {
  let owner: any, barberU: any, client: any, client2: any, admin: any, shopId: number, barberId: number, serviceId: number;

  it('OTP login: wrong code fails, right code signs in, requests are rate limited', async () => {
    await http().post('/auth/otp/request').send({ phone: '01099999999' }).expect(201);
    await http().post('/auth/otp/verify').send({ phone: '01099999999', code: '000000' }).expect(401);
    await http().post('/auth/otp/request').send({ phone: '123' }).expect(400);
    for (let i = 0; i < 2; i++) await http().post('/auth/otp/request').send({ phone: '01099999999' }).expect(201);
    await http().post('/auth/otp/request').send({ phone: '01099999999' }).expect(429);
    await http().get('/auth/me').expect(401);
  });

  it('owner opens a shop that stays hidden until the admin approves it', async () => {
    owner = await login('01011111111', 'Owner');
    admin = await login('01022222222', 'Admin');
    await db.query(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
    const r = await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'صالون الأمير', nameEn: 'Prince Salon', lat: 30.0444, lng: 31.2357, city: 'Cairo' }).expect(201);
    shopId = Number(r.body.id);
    expect(r.body.status).toBe('pending');
    await http().get(`/shops/${shopId}`).expect(404);
    const near1 = await http().get('/shops/nearby?lat=30.04&lng=31.23').expect(200);
    expect(near1.body).toHaveLength(0);
    await http().patch(`/admin/shops/${shopId}/status`).set(auth(owner.token)).send({ status: 'active' }).expect(403);
    await http().patch(`/admin/shops/${shopId}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
  });

  it('nearby search sorts by distance and respects the radius', async () => {
    const far = await http().post('/shops').set(auth(owner.token)).send({ nameAr: 'بعيد', lat: 31.2001, lng: 29.9187 }).expect(201); // Alexandria
    await http().patch(`/admin/shops/${far.body.id}/status`).set(auth(admin.token)).send({ status: 'active' }).expect(200);
    const near = await http().get('/shops/nearby?lat=30.05&lng=31.24&radiusKm=10').expect(200);
    expect(near.body.map((s: any) => Number(s.id))).toEqual([shopId]);
    expect(near.body[0].distance_km).toBeGreaterThan(0.5);
    expect(near.body[0].distance_km).toBeLessThan(2);
    const wide = await http().get('/shops/nearby?lat=30.05&lng=31.24&radiusKm=50').expect(200);
    expect(wide.body).toHaveLength(1); // Alexandria is about 180 km away
  });

  it('owner adds a service and a barber with working hours', async () => {
    const s = await http().post(`/shops/${shopId}/services`).set(auth(owner.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 15000 }).expect(201);
    serviceId = Number(s.body.id);
    await http().post(`/shops/${shopId}/services`).set(auth(owner.token)).send({ nameAr: 'x', durationMin: 1, pricePiasters: 1 }).expect(400);
    barberU = await login('01033333333', 'Hassan');
    const b = await http().post(`/shops/${shopId}/barbers`).set(auth(owner.token)).send({ phone: '01033333333' }).expect(201);
    barberId = Number(b.body.id);
    const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '10:00', end: '18:00' }));
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(owner.token)).send({ hours }).expect(200);
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(owner.token)).send({ hours: [{ weekday: 1, start: '18:00', end: '10:00' }] }).expect(400);
    const stranger = await login('01044444444');
    await http().put(`/barbers/${barberId}/working-hours`).set(auth(stranger.token)).send({ hours }).expect(403);
  });

  let slot: string;
  it('availability lists 15-minute slots inside working hours only', async () => {
    const date = cairoDay(2);
    const a = await http().get(`/barbers/${barberId}/availability?date=${date}&serviceIds=${serviceId}`).expect(200);
    expect(a.body.durationMin).toBe(30);
    // 10:00 to 18:00 with a 30-minute service: last start 17:30 -> 31 slots
    expect(a.body.slots).toHaveLength(31);
    slot = a.body.slots[4]; // 11:00 Cairo
  });

  it('a client books a slot; a second client cannot take it, even concurrently', async () => {
    client = await login('01055555555', 'Mona');
    client2 = await login('01066666666', 'Karim');
    const [r1, r2] = await Promise.all([
      http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot }),
      http().post('/bookings').set(auth(client2.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const ok = r1.status === 201 ? r1 : r2;
    expect(ok.body.total_piasters).toBe(15000);
    // overlapping (starts 15 min later, inside the first 30-minute visit) is also refused
    const overlap = new Date(new Date(slot).getTime() + 15 * 60000).toISOString();
    await http().post('/bookings').set(auth(client2.token)).send({ barberId, serviceIds: [serviceId], startsAt: overlap }).expect(409);
    const a = await http().get(`/barbers/${barberId}/availability?date=${cairoDay(2)}&serviceIds=${serviceId}`).expect(200);
    expect(a.body.slots).not.toContain(slot);
    // the winner is whichever request got in first
    if (r1.status !== 201) client = client2;
  });

  it('rejects bookings outside working hours or in the past', async () => {
    const early = new Date(new Date(slot).getTime() - 3 * 3600000).toISOString(); // 08:00 Cairo
    await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: early }).expect(400);
    await http().post('/bookings').set(auth(client.token)).send({ barberId, serviceIds: [serviceId], startsAt: new Date(Date.now() - 3600000).toISOString() }).expect(400);
  });

  it('cancel frees the slot, and only the client may cancel', async () => {
    const mine = await http().get('/bookings/mine').set(auth(client.token)).expect(200);
    const id = mine.body[0].id;
    await http().patch(`/bookings/${id}/cancel`).set(auth(barberU.token)).expect(403);
    await http().patch(`/bookings/${id}/cancel`).set(auth(client.token)).expect(200);
    await http().post('/bookings').set(auth(client2.token)).send({ barberId, serviceIds: [serviceId], startsAt: slot }).expect(201);
  });

  it('review needs a completed visit, once, by the client; averages update', async () => {
    // an older visit that has already happened, inserted directly so the test does not wait
    const past = await db.one(
      `INSERT INTO bookings(client_id, barber_id, shop_id, starts_at, ends_at, status, total_piasters)
       VALUES ($1,$2,$3, now() - interval '3 hours', now() - interval '2.5 hours', 'booked', 15000) RETURNING id`, [client.id, barberId, shopId]);
    await http().post(`/bookings/${past.id}/review`).set(auth(client.token)).send({ stars: 5 }).expect(400); // not completed yet
    await http().patch(`/bookings/${past.id}/status`).set(auth(client.token)).send({ status: 'completed' }).expect(403);
    await http().patch(`/bookings/${past.id}/status`).set(auth(barberU.token)).send({ status: 'completed' }).expect(200);
    await http().patch(`/bookings/${past.id}/status`).set(auth(barberU.token)).send({ status: 'no_show' }).expect(400);
    await http().post(`/bookings/${past.id}/review`).set(auth(client2.token)).send({ stars: 5 }).expect(403);
    await http().post(`/bookings/${past.id}/review`).set(auth(client.token)).send({ stars: 6 }).expect(400);
    await http().post(`/bookings/${past.id}/review`).set(auth(client.token)).send({ stars: 4, comment: 'ممتاز' }).expect(201);
    await http().post(`/bookings/${past.id}/review`).set(auth(client.token)).send({ stars: 5 }).expect(409);
    const shop = await http().get(`/shops/${shopId}`).expect(200);
    expect(Number(shop.body.avg_rating)).toBe(4);
    expect(shop.body.barbers[0].review_count).toBe(1);
    const revs = await http().get(`/barbers/${barberId}/reviews`).expect(200);
    expect(revs.body[0].comment).toBe('ممتاز');
  });

  it('barber sees their own schedule', async () => {
    const s = await http().get('/bookings/schedule').set(auth(barberU.token)).expect(200);
    expect(s.body.length).toBeGreaterThan(0);
    const none = await http().get('/bookings/schedule').set(auth(client.token)).expect(200);
    expect(none.body).toHaveLength(0);
  });
});
