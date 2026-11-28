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
async function login(phone: string, name?: string) {
  await http().post('/auth/otp/request').send({ phone }).expect(201);
  const code = /code is (\d{6})/.exec(sms.last.get(normalizeEgyptPhone(phone)!)!)![1];
  const r = await http().post('/auth/otp/verify').send({ phone, code, name }).expect(201);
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

describe('owner and admin lists used by the web app', () => {
  it('an owner sees only their own shops, including pending ones, with services, barbers, hours and loyalty', async () => {
    const admin = await login('01022222222', 'Admin');
    await db.query(`UPDATE users SET role='admin' WHERE id=$1`, [admin.id]);
    const o1 = await login('01011111111', 'Owner 1');
    const o2 = await login('01012121212', 'Owner 2');
    await http().get('/shops/mine').expect(401);
    const s1 = await http().post('/shops').set(auth(o1.token)).send({ nameAr: 'أ', lat: 30, lng: 31, city: 'Cairo' }).expect(201);
    await http().post('/shops').set(auth(o2.token)).send({ nameAr: 'ب', lat: 30, lng: 31 }).expect(201);
    await http().post(`/shops/${s1.body.id}/services`).set(auth(o1.token)).send({ nameAr: 'حلاقة', durationMin: 30, pricePiasters: 10000 }).expect(201);
    const b = await http().post(`/shops/${s1.body.id}/barbers`).set(auth(o1.token)).send({ phone: '01033333333', name: 'Hassan' }).expect(201);
    await http().put(`/barbers/${b.body.id}/working-hours`).set(auth(o1.token)).send({ hours: [{ weekday: 1, start: '10:00', end: '18:00' }] }).expect(200);
    const mine = await http().get('/shops/mine').set(auth(o1.token)).expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0]).toMatchObject({ status: 'pending', name_ar: 'أ' });
    expect(mine.body[0].services).toHaveLength(1);
    expect(mine.body[0].barbers[0]).toMatchObject({ name: 'Hassan', hours: [{ weekday: 1, start: '10:00', end: '18:00' }] });
    expect(mine.body[0].loyalty).toEqual({ enabled: false, visits_required: 10, voucher_valid_days: 60 });

    await http().get('/admin/shops').set(auth(o1.token)).expect(403);
    const all = await http().get('/admin/shops').set(auth(admin.token)).expect(200);
    expect(all.body).toHaveLength(2);
    expect(all.body[0]).toHaveProperty('owner_phone');
    expect((await http().get('/admin/shops?status=active').set(auth(admin.token)).expect(200)).body).toHaveLength(0);
  });
});
