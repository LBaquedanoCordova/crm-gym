import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './auth.service.js';
import { AuthRouter } from './auth.router.js';
import { CookieService } from './cookie.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

@Module({
  // Secretos/TTL se pasan por llamada en TokenService (access y refresh distintos).
  // RateLimitService llega del RateLimitModule global (store único compartido).
  imports: [JwtModule.register({})],
  providers: [AuthService, AuthRouter, CookieService, PasswordService, TokenService],
  exports: [AuthRouter, CookieService, TokenService, PasswordService, AuthService],
})
export class AuthModule {}
