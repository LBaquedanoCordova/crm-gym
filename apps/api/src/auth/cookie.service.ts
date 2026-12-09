import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { parseDurationToMs } from '../common/utils/duration.js';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

@Injectable()
export class CookieService {
  constructor(private readonly config: AppConfigService) {}

  private baseOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      sameSite: 'lax',
      domain: this.config.get('COOKIE_DOMAIN'),
      path: '/',
    };
  }

  setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    res.cookie(ACCESS_COOKIE, accessToken, {
      ...this.baseOptions(),
      maxAge: parseDurationToMs(this.config.get('JWT_ACCESS_TTL')),
    });
    res.cookie(REFRESH_COOKIE, refreshToken, {
      ...this.baseOptions(),
      maxAge: parseDurationToMs(this.config.get('JWT_REFRESH_TTL')),
    });
  }

  clearAuthCookies(res: Response): void {
    const options = this.baseOptions();
    res.clearCookie(ACCESS_COOKIE, options);
    res.clearCookie(REFRESH_COOKIE, options);
  }

  readAccessToken(req: Request): string | undefined {
    return req.cookies?.[ACCESS_COOKIE];
  }

  readRefreshToken(req: Request): string | undefined {
    return req.cookies?.[REFRESH_COOKIE];
  }
}
