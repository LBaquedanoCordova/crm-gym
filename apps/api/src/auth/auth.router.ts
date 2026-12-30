import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { publicProcedure, router } from '../trpc/trpc.js';
import { RateLimitService, type RateLimitOptions } from '../trpc/rate-limit.service.js';
import { toPublicUser } from '../users/user.view.js';
import { AuthService } from './auth.service.js';
import { CookieService } from './cookie.service.js';
import { loginSchema } from '@crm-gym/shared';

/** IP del cliente (requiere `trust proxy` en producción detrás de Railway). */
function clientIp(req: Request): string {
  return req.ip ?? 'unknown';
}

@Injectable()
export class AuthRouter {
  // Límite por IP para mutaciones públicas sensibles (mitiga fuerza bruta). El tope
  // es configurable (AUTH_RATE_LIMIT_MAX, default 10) para poder elevarlo en E2E.
  private readonly authRateLimit: RateLimitOptions;

  constructor(
    private readonly auth: AuthService,
    private readonly cookies: CookieService,
    private readonly rateLimiter: RateLimitService,
    config: AppConfigService,
  ) {
    this.authRateLimit = { windowMs: 5 * 60_000, max: config.get('AUTH_RATE_LIMIT_MAX') };
  }

  build() {
    return router({
      login: publicProcedure
        .use(({ ctx, next }) => {
          this.rateLimiter.hit(`login:${clientIp(ctx.req)}`, this.authRateLimit);
          return next();
        })
        .input(loginSchema)
        .mutation(async ({ input, ctx }) => {
          const { user, accessToken, refreshToken } = await this.auth.login(input);
          this.cookies.setAuthCookies(ctx.res, accessToken, refreshToken);
          return { user: toPublicUser(user) };
        }),

      refresh: publicProcedure
        .use(({ ctx, next }) => {
          this.rateLimiter.hit(`refresh:${clientIp(ctx.req)}`, this.authRateLimit);
          return next();
        })
        .mutation(async ({ ctx }) => {
          const token = this.cookies.readRefreshToken(ctx.req);
          const { user, accessToken, refreshToken } = await this.auth.refresh(token);
          this.cookies.setAuthCookies(ctx.res, accessToken, refreshToken);
          return { user: toPublicUser(user) };
        }),

      logout: publicProcedure
        .use(({ ctx, next }) => {
          this.rateLimiter.hit(`logout:${clientIp(ctx.req)}`, this.authRateLimit);
          return next();
        })
        .mutation(async ({ ctx }) => {
          const token = this.cookies.readRefreshToken(ctx.req);
          await this.auth.logout(token);
          this.cookies.clearAuthCookies(ctx.res);
          return { success: true };
        }),
    });
  }
}
