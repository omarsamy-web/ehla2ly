import { BadRequestException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomInt } from 'crypto';
import { Db } from '../db/db.service';
import { normalizeEgyptPhone } from './phone';
import { SmsSender } from './sms';

const OTP_TTL_MIN = 5;
const MAX_REQUESTS_PER_10_MIN = 3;
const MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  constructor(private db: Db, private jwt: JwtService, private sms: SmsSender) {}

  private hash(phone: string, code: string) {
    return createHash('sha256').update(`${phone}:${code}:${process.env.JWT_SECRET}`).digest('hex');
  }

  async requestOtp(rawPhone: string) {
    const phone = normalizeEgyptPhone(rawPhone);
    if (!phone) throw new BadRequestException('invalid_phone');
    const recent = await this.db.one<{ n: string }>(
      `SELECT count(*) n FROM otp_codes WHERE phone=$1 AND created_at > now() - interval '10 minutes'`, [phone]);
    if (Number(recent!.n) >= MAX_REQUESTS_PER_10_MIN) throw new HttpException('too_many_requests', 429);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.db.query(
      `INSERT INTO otp_codes(phone, code_hash, expires_at) VALUES ($1,$2, now() + make_interval(mins => $3))`,
      [phone, this.hash(phone, code), OTP_TTL_MIN]);
    await this.sms.send(phone, `7la2: your code is ${code}. It expires in ${OTP_TTL_MIN} minutes.`);
    return { ok: true, expiresInSeconds: OTP_TTL_MIN * 60 };
  }

  async verifyOtp(rawPhone: string, code: string, name?: string, referralCode?: string) {
    const phone = normalizeEgyptPhone(rawPhone);
    if (!phone || !/^\d{6}$/.test(String(code))) throw new BadRequestException('invalid_input');
    const otp = await this.db.one(
      `SELECT * FROM otp_codes WHERE phone=$1 AND consumed_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`, [phone]);
    if (!otp || otp.attempts >= MAX_ATTEMPTS) throw new UnauthorizedException('invalid_code');
    if (otp.code_hash !== this.hash(phone, code)) {
      await this.db.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id=$1', [otp.id]);
      throw new UnauthorizedException('invalid_code');
    }
    await this.db.query('UPDATE otp_codes SET consumed_at = now() WHERE id=$1', [otp.id]);
    const user = await this.db.one(
      `INSERT INTO users(phone, name) VALUES ($1,$2)
       ON CONFLICT (phone) DO UPDATE SET name = COALESCE(users.name, EXCLUDED.name)
       RETURNING id, phone, name, role, language, status, (xmax = 0) AS is_new`, [phone, name ?? null]);
    if (user.status !== 'active') throw new UnauthorizedException('suspended');
    // First admin(s): phone numbers listed in ADMIN_PHONES become admin once they prove the number with a code.
    const admins = (process.env.ADMIN_PHONES ?? '').split(',').map((x) => normalizeEgyptPhone(x.trim())).filter(Boolean);
    if (admins.includes(phone) && user.role !== 'admin') {
      await this.db.query(`UPDATE users SET role='admin' WHERE id=$1`, [user.id]);
      user.role = 'admin';
    }
    // a referral only counts for a brand-new account and never for yourself
    if (user.is_new && referralCode) {
      await this.db.query(
        `INSERT INTO referrals(referrer_id, referred_id) SELECT id, $2 FROM users WHERE referral_code = upper($1) AND id <> $2 ON CONFLICT DO NOTHING`,
        [String(referralCode).trim(), user.id]);
    }
    delete user.is_new;
    const token = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return { token, user };
  }
}
