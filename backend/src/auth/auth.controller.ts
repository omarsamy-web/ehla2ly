import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard, AuthUser, CurrentUser } from './guards';
import { Db } from '../db/db.service';
import { RateLimit, RateLimitGuard } from '../common/rate-limit';

@Controller('auth')
@UseGuards(RateLimitGuard)
export class AuthController {
  constructor(private auth: AuthService, private db: Db) {}

  // limits are per client IP; the per-phone limits in AuthService still apply on top
  @Post('otp/request') @RateLimit('otp-request', 10, 3600)
  request(@Body() b: { phone: string }) { return this.auth.requestOtp(b?.phone); }

  @Post('otp/verify') @RateLimit('otp-verify', 30, 900)
  verify(@Body() b: { phone: string; code: string; name?: string; referralCode?: string }) { return this.auth.verifyOtp(b?.phone, b?.code, b?.name, b?.referralCode); }

  @Post('register') @RateLimit('register', 10, 3600)
  register(@Body() b: { phone: string; password: string; name?: string; referralCode?: string }) {
    return this.auth.register(b?.phone, b?.password, b?.name, b?.referralCode);
  }

  @Post('login') @RateLimit('login', 30, 900)
  login(@Body() b: { phone: string; password: string }) { return this.auth.login(b?.phone, b?.password); }

  @Post('password')
  @UseGuards(AuthGuard)
  password(@CurrentUser() u: AuthUser, @Body() b: { current?: string; password: string }) {
    return this.auth.changePassword(u.id, b?.current, b?.password);
  }

  @Post('phone/request') @RateLimit('phone-request', 10, 3600)
  @UseGuards(AuthGuard)
  phoneRequest(@CurrentUser() u: AuthUser) { return this.auth.requestOwnPhoneCode(u.id); }

  @Post('phone/verify') @RateLimit('phone-verify', 30, 900)
  @UseGuards(AuthGuard)
  phoneVerify(@CurrentUser() u: AuthUser, @Body() b: { code: string }) { return this.auth.verifyOwnPhone(u.id, b?.code); }

  @Post('logout-all')
  @UseGuards(AuthGuard)
  logoutAll(@CurrentUser() u: AuthUser) { return this.auth.logoutAll(u.id); }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() u: AuthUser) {
    return this.db.one('SELECT id, phone, name, role, language, (password_hash IS NOT NULL) AS has_password, (phone_verified_at IS NOT NULL) AS phone_verified FROM users WHERE id=$1', [u.id]);
  }
}
