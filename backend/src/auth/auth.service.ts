import { BadRequestException, ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { Db } from '../db/db.service';
import { normalizeEgyptPhone } from './phone';
import { SmsSender } from './sms';
import { dummyHash, hashPassword, MAX_PASSWORD, MIN_PASSWORD, verifyPassword } from './password';

const OTP_TTL_MIN = 5;
const MAX_REQUESTS_PER_10_MIN = 3;
const MAX_ATTEMPTS = 5;
const MAX_LOGIN_FAILURES = 5;      // wrong passwords per phone ...
const LOGIN_WINDOW_MIN = 15;       // ... within this many minutes

@Injectable()
export class AuthService {
  constructor(private db: Db, private jwt: JwtService, private sms: SmsSender) {}

  private hash(phone: string, code: string) {
    // keyed hash, with a key derived from (not equal to) the JWT secret
    const key = createHmac('sha256', process.env.JWT_SECRET!).update('otp-v1').digest();
    return createHmac('sha256', key).update(`${phone}:${code}`).digest('hex');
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

  /** Checks and burns a sign-in code. Throws invalid_code. */
  private async consumeOtp(phone: string, code: string) {
    if (!/^\d{6}$/.test(String(code))) throw new BadRequestException('invalid_input');
    const otp = await this.db.one(
      `SELECT id FROM otp_codes WHERE phone=$1 AND consumed_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`, [phone]);
    if (!otp) throw new UnauthorizedException('invalid_code');
    // Spend one attempt BEFORE comparing, in a single atomic statement. Parallel guesses each take their own
    // attempt, so at most MAX_ATTEMPTS guesses are ever compared, however many requests arrive at once.
    const spent = await this.db.one<{ code_hash: string }>(
      `UPDATE otp_codes SET attempts = attempts + 1 WHERE id=$1 AND attempts < $2 AND consumed_at IS NULL RETURNING code_hash`, [otp.id, MAX_ATTEMPTS]);
    if (!spent) throw new UnauthorizedException('invalid_code');
    const a = Buffer.from(spent.code_hash), b = Buffer.from(this.hash(phone, code));
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('invalid_code');
    // a code works once, even if the right guess arrives twice at the same moment
    const used = await this.db.one(`UPDATE otp_codes SET consumed_at = now() WHERE id=$1 AND consumed_at IS NULL RETURNING id`, [otp.id]);
    if (!used) throw new UnauthorizedException('invalid_code');
  }

  async verifyOtp(rawPhone: string, code: string, name?: string, referralCode?: string) {
    const phone = normalizeEgyptPhone(rawPhone);
    if (!phone) throw new BadRequestException('invalid_input');
    await this.consumeOtp(phone, code);
    const user = await this.db.one(
      `INSERT INTO users(phone, name, phone_verified_at) VALUES ($1,$2, now())
       ON CONFLICT (phone) DO UPDATE SET name = COALESCE(users.name, EXCLUDED.name), phone_verified_at = COALESCE(users.phone_verified_at, now())
       RETURNING id, phone, name, role, language, status, token_version, (xmax = 0) AS is_new`, [phone, name ?? null]);
    if (user.status !== 'active') throw new UnauthorizedException('suspended');
    if (user.is_new) await this.linkReferral(user.id, referralCode);
    return this.session(user);
  }

  /** Sends a code to the signed-in user's own number (for password accounts that have not proven it yet). */
  async requestOwnPhoneCode(userId: number) {
    const u = await this.db.one('SELECT phone FROM users WHERE id=$1', [userId]);
    return this.requestOtp(u!.phone);
  }

  /** Marks the signed-in user's number as verified when the code is right. Does not change the session. */
  async verifyOwnPhone(userId: number, code: string) {
    const u = await this.db.one('SELECT phone FROM users WHERE id=$1', [userId]);
    await this.consumeOtp(u!.phone, code);
    await this.db.query('UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, now()) WHERE id=$1', [userId]);
    return { ok: true };
  }

  /** Creates an account with phone + password and signs it in. */
  async register(rawPhone: string, password: string, name?: string, referralCode?: string) {
    const phone = normalizeEgyptPhone(rawPhone);
    if (!phone) throw new BadRequestException('invalid_phone');
    this.checkPassword(password);
    const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : null;
    const user = await this.db.one(
      `INSERT INTO users(phone, name, password_hash) VALUES ($1,$2,$3)
       ON CONFLICT (phone) DO NOTHING
       RETURNING id, phone, name, role, language, status, token_version`, [phone, cleanName, await hashPassword(password)]);
    // An existing account (with or without a password) is never taken over by signing up again.
    if (!user) throw new ConflictException('phone_taken');
    await this.linkReferral(user.id, referralCode);
    return this.session(user);
  }

  /** Signs in with phone + password. */
  async login(rawPhone: string, password: string) {
    const phone = normalizeEgyptPhone(rawPhone);
    if (!phone || typeof password !== 'string' || !password) throw new BadRequestException('invalid_input');
    const fails = await this.db.one<{ n: string }>(
      `SELECT count(*) n FROM login_failures WHERE phone=$1 AND created_at > now() - make_interval(mins => $2)`, [phone, LOGIN_WINDOW_MIN]);
    if (Number(fails!.n) >= MAX_LOGIN_FAILURES) throw new HttpException('too_many_attempts', 429);
    const user = await this.db.one(
      'SELECT id, phone, name, role, language, status, token_version, password_hash FROM users WHERE phone=$1', [phone]);
    const ok = user ? await verifyPassword(password.slice(0, MAX_PASSWORD), user.password_hash) : (await dummyHash(), false);
    if (!ok) {
      await this.db.query('INSERT INTO login_failures(phone) VALUES ($1)', [phone]);
      throw new UnauthorizedException('invalid_credentials');
    }
    await this.db.query('DELETE FROM login_failures WHERE phone=$1', [phone]);
    if (user!.status !== 'active') throw new UnauthorizedException('suspended');
    delete user!.password_hash;
    return this.session(user);
  }

  /** Sets or changes the signed-in user's password. The current one is required when there is one. */
  async changePassword(userId: number, current: string | undefined, next: string) {
    this.checkPassword(next);
    const u = await this.db.one('SELECT password_hash FROM users WHERE id=$1', [userId]);
    if (u?.password_hash && !(await verifyPassword(String(current ?? ''), u.password_hash))) throw new UnauthorizedException('wrong_password');
    // a new password signs out every other device; this device gets a fresh token
    const row = await this.db.one(
      `UPDATE users SET password_hash=$2, token_version = token_version + 1 WHERE id=$1 RETURNING id, role, token_version`, [userId, await hashPassword(next)]);
    return { ok: true, token: await this.jwt.signAsync({ sub: row!.id, role: row!.role, tv: row!.token_version }) };
  }

  /** Signs the user out of every device. */
  async logoutAll(userId: number) {
    await this.db.query('UPDATE users SET token_version = token_version + 1 WHERE id=$1', [userId]);
    return { ok: true };
  }

  private checkPassword(password: unknown) {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) throw new BadRequestException('weak_password');
  }

  // a referral only counts for a brand-new account and never for yourself
  private async linkReferral(userId: number, referralCode?: string) {
    if (!referralCode) return;
    await this.db.query(
      `INSERT INTO referrals(referrer_id, referred_id) SELECT id, $2 FROM users WHERE referral_code = upper($1) AND id <> $2 ON CONFLICT DO NOTHING`,
      [String(referralCode).trim(), userId]);
  }

  /** Applies ADMIN_PHONES and issues the token. */
  private async session(user: any) {
    // First admin(s): phone numbers listed in ADMIN_PHONES become admin when they sign in.
    const admins = (process.env.ADMIN_PHONES ?? '').split(',').map((x) => normalizeEgyptPhone(x.trim())).filter(Boolean);
    if (admins.includes(user.phone) && user.role !== 'admin') {
      await this.db.query(`UPDATE users SET role='admin' WHERE id=$1`, [user.id]);
      user.role = 'admin';
    }
    delete user.is_new;
    const token = await this.jwt.signAsync({ sub: user.id, role: user.role, tv: user.token_version });
    delete user.token_version;
    return { token, user };
  }
}
