process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ehla:ehla@localhost:5432/ehla2ly_test';

import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { Db } from '../src/db/db.service';

let app: INestApplication, db: Db;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  await app.init();
  db = app.get(Db);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
});
afterAll(() => app.close());

describe('password auth', () => {
  it('registers, then signs in without any code', async () => {
    const r = await http().post('/auth/register').send({ phone: '01011111111', password: 'secret-pass', name: 'Ali' }).expect(201);
    expect(r.body.user.role).toBe('client');
    expect(r.body.user.password_hash).toBeUndefined();
    const l = await http().post('/auth/login').send({ phone: '+201011111111', password: 'secret-pass' }).expect(201);
    const me = await http().get('/auth/me').set('Authorization', `Bearer ${l.body.token}`).expect(200);
    expect(me.body.name).toBe('Ali');
  });
  it('rejects short passwords, bad phones and duplicate phones', async () => {
    await http().post('/auth/register').send({ phone: '01022222222', password: 'short' }).expect(400);
    await http().post('/auth/register').send({ phone: '123', password: 'secret-pass' }).expect(400);
    await http().post('/auth/register').send({ phone: '01011111111', password: 'another-pass' }).expect(409);
  });
  it('gives the same answer for a wrong password and an unknown phone', async () => {
    const a = await http().post('/auth/login').send({ phone: '01011111111', password: 'wrong-pass' }).expect(401);
    const b = await http().post('/auth/login').send({ phone: '01099999999', password: 'wrong-pass' }).expect(401);
    expect(a.body.message).toBe(b.body.message);
  });
  it('locks the account after 5 wrong passwords, even for the right one', async () => {
    await http().post('/auth/register').send({ phone: '01033333333', password: 'secret-pass' }).expect(201);
    for (let i = 0; i < 5; i++) await http().post('/auth/login').send({ phone: '01033333333', password: 'nope-nope' }).expect(401);
    await http().post('/auth/login').send({ phone: '01033333333', password: 'secret-pass' }).expect(429);
  });
  it('blocks suspended users', async () => {
    await http().post('/auth/register').send({ phone: '01044444444', password: 'secret-pass' }).expect(201);
    await db.query(`UPDATE users SET status='suspended' WHERE phone='+201044444444'`);
    await http().post('/auth/login').send({ phone: '01044444444', password: 'secret-pass' }).expect(401);
  });
  it('promotes ADMIN_PHONES to admin only outside production', async () => {
    process.env.ADMIN_PHONES = '01055555555';
    process.env.NODE_ENV = 'production';
    const p = await http().post('/auth/register').send({ phone: '01055555555', password: 'secret-pass' }).expect(201);
    expect(p.body.user.role).toBe('client');
    process.env.NODE_ENV = 'test';
    process.env.ADMIN_PHONES = '01055555557';
    const a = await http().post('/auth/register').send({ phone: '01055555557', password: 'secret-pass' }).expect(201);
    expect(a.body.user.role).toBe('admin');
    delete process.env.ADMIN_PHONES;
  });
});
