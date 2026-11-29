import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './guards';
import { ConsoleSms, SmsSender } from './sms';

/** No fallback secret: a missing JWT_SECRET must stop the server, never sign tokens with a public default. */
function requireSecret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is required');
  return s;
}

@Global()
@Module({
  imports: [JwtModule.register({ global: true, secret: requireSecret(), signOptions: { expiresIn: '7d' } })],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, ConsoleSms, { provide: SmsSender, useExisting: ConsoleSms }],
  exports: [AuthGuard, SmsSender],
})
export class AuthModule {}
