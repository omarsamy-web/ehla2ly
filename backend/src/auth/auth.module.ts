import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './guards';
import { ConsoleSms, SmsSender } from './sms';

@Global()
@Module({
  imports: [JwtModule.register({ global: true, secret: process.env.JWT_SECRET ?? 'dev-secret', signOptions: { expiresIn: '30d' } })],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, ConsoleSms, { provide: SmsSender, useExisting: ConsoleSms }],
  exports: [AuthGuard, SmsSender],
})
export class AuthModule {}
