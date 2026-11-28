process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';
process.env.ADMIN_PHONES = '01155555555';

import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { Db } from '../src/db/db.service';

let app: INestApplication, db: Db;
const http = () => request(app.getHttpServer());
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  await app.init();
  db = app.get(Db);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
});
afterAll(() => app.close());

describe('password login', () => {
  it('registers, signs in, and never stores the plain password', async () => {
    const r = await http().post('/auth/register').send({ phone: '01012340000', password: 'secret-pass-1', name: ' Omar ' }).expect(201);
    expect(r.body.token).toBeTruthy();
    expect(r.body.user).toMatchObject({ phone: '+201012340000', name: 'Omar', role: 'client' });
    expect(r.body.user.password_hash).toBeUndefined();
    const row = await db.one('SELECT password_hash FROM users WHERE phone=$1', ['+201012340000']);
    expect(row.password_hash).toMatch(/^scrypt\$/);
    expect(row.password_hash).not.toContain('secret-pass-1');

    const l = await http().post('/auth/login').send({ phone: '+20 101 234 0000', password: 'secret-pass-1' }).expect(201);
    expect(l.body.user.password_hash).toBeUndefined();
    const me = await http().get('/auth/me').set(auth(l.body.token)).expect(200);
    expect(me.body).toMatchObject({ phone: '+201012340000', has_password: true });
  });

  it('rejects bad input, duplicates and wrong passwords', async () => {
    await http().post('/auth/register').send({ phone: '123', password: 'longenough' }).expect(400);
    await http().post('/auth/register').send({ phone: '01012340001', password: 'short' }).expect(400);
    await http().post('/auth/register').send({ phone: '01012340000', password: 'another-pass' }).expect(409);
    await http().post('/auth/login').send({ phone: '01012340000', password: 'wrong-pass' }).expect(401);
    await http().post('/auth/login').send({ phone: '01019999999', password: 'whatever-1' }).expect(401);
    await http().post('/auth/login').send({}).expect(400);
  });

  it('locks a phone after 5 wrong passwords for 15 minutes', async () => {
    await http().post('/auth/register').send({ phone: '01212340000', password: 'right-pass-1' }).expect(201);
    for (let i = 0; i < 5; i++) await http().post('/auth/login').send({ phone: '01212340000', password: 'nope-nope' }).expect(401);
    await http().post('/auth/login').send({ phone: '01212340000', password: 'right-pass-1' }).expect(429);
  });

  it('changes password with the current one, and ADMIN_PHONES still works', async () => {
    const r = await http().post('/auth/register').send({ phone: '01155555555', password: 'admin-pass-1' }).expect(201);
    expect(r.body.user.role).toBe('admin');
    await http().post('/auth/password').set(auth(r.body.token)).send({ current: 'bad', password: 'admin-pass-2' }).expect(401);
    await http().post('/auth/password').set(auth(r.body.token)).send({ current: 'admin-pass-1', password: 'admin-pass-2' }).expect(201);
    await http().post('/auth/login').send({ phone: '01155555555', password: 'admin-pass-1' }).expect(401);
    await http().post('/auth/login').send({ phone: '01155555555', password: 'admin-pass-2' }).expect(201);
  });

  it('links a referral code on sign up', async () => {
    const a = await http().post('/auth/register').send({ phone: '01512340000', password: 'friend-pass-1' }).expect(201);
    const me = await http().get('/referrals/me').set(auth(a.body.token)).expect(200);
    const b = await http().post('/auth/register').send({ phone: '01512340001', password: 'friend-pass-2', referralCode: me.body.code.toLowerCase() }).expect(201);
    const link = await db.one('SELECT referrer_id FROM referrals WHERE referred_id=$1', [b.body.user.id]);
    expect(Number(link.referrer_id)).toBe(Number(a.body.user.id));
  });
});
