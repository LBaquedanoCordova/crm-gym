import { Injectable } from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { AppConfigService } from '../config/app-config.service.js';
import type { AccessTokenPayload, RefreshTokenPayload } from './auth.types.js';

/**
 * Única fuente de verdad para firmar/verificar JWT. Secretos y TTL distintos
 * para access (corto) y refresh (largo). La usa el AuthService y el contexto tRPC.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
  ) {}

  signAccess(payload: AccessTokenPayload): Promise<string> {
    const options: JwtSignOptions = {
      secret: this.config.get('JWT_ACCESS_SECRET'),
      // El valor se valida en el schema de env; ms acepta cadenas como '15m'.
      expiresIn: this.config.get('JWT_ACCESS_TTL') as JwtSignOptions['expiresIn'],
    };
    return this.jwt.signAsync(payload, options);
  }

  signRefresh(payload: RefreshTokenPayload): Promise<string> {
    const options: JwtSignOptions = {
      secret: this.config.get('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get('JWT_REFRESH_TTL') as JwtSignOptions['expiresIn'],
    };
    return this.jwt.signAsync(payload, options);
  }

  verifyAccess(token: string): Promise<AccessTokenPayload> {
    return this.jwt.verifyAsync<AccessTokenPayload>(token, {
      secret: this.config.get('JWT_ACCESS_SECRET'),
    });
  }

  verifyRefresh(token: string): Promise<RefreshTokenPayload> {
    return this.jwt.verifyAsync<RefreshTokenPayload>(token, {
      secret: this.config.get('JWT_REFRESH_SECRET'),
    });
  }
}
