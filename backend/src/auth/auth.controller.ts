import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard, AuthUser, CurrentUser } from './guards';
import { Db } from '../db/db.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private db: Db) {}

  @Post('otp/request')
  request(@Body() b: { phone: string }) { return this.auth.requestOtp(b?.phone); }

  @Post('otp/verify')
  verify(@Body() b: { phone: string; code: string; name?: string; referralCode?: string }) { return this.auth.verifyOtp(b?.phone, b?.code, b?.name, b?.referralCode); }

  @Post('register')
  register(@Body() b: { phone: string; password: string; name?: string; referralCode?: string }) {
    return this.auth.register(b?.phone, b?.password, b?.name, b?.referralCode);
  }

  @Post('login')
  login(@Body() b: { phone: string; password: string }) { return this.auth.login(b?.phone, b?.password); }

  @Post('password')
  @UseGuards(AuthGuard)
  password(@CurrentUser() u: AuthUser, @Body() b: { current?: string; password: string }) {
    return this.auth.changePassword(u.id, b?.current, b?.password);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() u: AuthUser) {
    return this.db.one('SELECT id, phone, name, role, language, (password_hash IS NOT NULL) AS has_password FROM users WHERE id=$1', [u.id]);
  }
}
