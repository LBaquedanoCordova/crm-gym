import type { UserRole } from '@prisma/client';

export interface AccessTokenPayload {
  /** userId */
  sub: string;
  tenantId: string;
  role: UserRole;
}

export interface RefreshTokenPayload {
  /** userId */
  sub: string;
  tenantId: string;
  /** refresh session id (RefreshToken.id) para rotación/revocación */
  sid: string;
}
