import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { RateLimitService } from '../trpc/rate-limit.service.js';
import { AuthService } from './auth.service.js';
import { AuthRouter } from './auth.router.js';
import { CookieService } from './cookie.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

@Module({
  // Secretos/TTL se pasan por llamada en TokenService (access y refresh distintos).
  imports: [JwtModule.register({})],
  providers: [AuthService, AuthRouter, CookieService, PasswordService, TokenService, RateLimitService],
  exports: [AuthRouter, CookieService, TokenService, PasswordService, AuthService],
})
export class AuthModule {}
