import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import { randomUUID } from 'node:crypto';
import type { User } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { runWithTenant } from '../prisma/tenant-context.js';
import { AppConfigService } from '../config/app-config.service.js';
import { AuditService } from '../audit/audit.service.js';
import { parseDurationToMs } from '../common/utils/duration.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';
import type { LoginInput } from '@crm-gym/shared';

export interface SessionResult {
  user: User;
  accessToken: string;
  refreshToken: string;
}

/** Tokens firmados + hash del refresh, calculados antes de abrir la transacción. */
interface PreparedSession {
  sid: string;
  accessToken: string;
  refreshToken: string;
  tokenHash: string;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  /** Resuelve el tenant por slug, busca el usuario y valida la contraseña. */
  async validateCredentials(input: LoginInput): Promise<User | null> {
    const tenant = await this.prisma.db.tenant.findUnique({
      where: { slug: input.tenantSlug },
    });
    if (!tenant) return null;

    const user = await runWithTenant(tenant.id, () =>
      this.prisma.db.user.findUnique({
        where: { tenantId_email: { tenantId: tenant.id, email: input.email } },
      }),
    );
    if (!user || !user.isActive) return null;

    const valid = await this.passwords.compare(input.password, user.passwordHash);
    return valid ? user : null;
  }

  async login(input: LoginInput): Promise<SessionResult> {
    const user = await this.validateCredentials(input);
    if (!user) {
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Credenciales inválidas.' });
    }

    // Firmado + hash fuera de la transacción (bcrypt es CPU): mantiene la tx mínima.
    const prepared = await this.prepareSession(user);

    // Unidad de trabajo atómica: la sesión y su auditoría commitean juntas.
    await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: prepared.sid,
          tenantId: user.tenantId,
          userId: user.id,
          tokenHash: prepared.tokenHash,
          expiresAt: prepared.expiresAt,
        },
      });
      await this.audit.record(
        {
          action: 'auth.login',
          entity: 'user',
          entityId: user.id,
          tenantId: user.tenantId,
          userId: user.id,
        },
        tx,
      );
    });

    return { user, accessToken: prepared.accessToken, refreshToken: prepared.refreshToken };
  }

  async refresh(refreshToken: string | undefined): Promise<SessionResult> {
    if (!refreshToken) {
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sesión inválida.' });
    }

    let payload;
    try {
      payload = await this.tokens.verifyRefresh(refreshToken);
    } catch {
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sesión inválida.' });
    }

    const { tenantId, sub: userId, sid } = payload;

    const stored = await runWithTenant(tenantId, () =>
      this.prisma.db.refreshToken.findUnique({ where: { id: sid } }),
    );

    // Reutilización de un refresh ya revocado (replay de un token rotado): señal
    // de robo. Se revoca TODA la familia de sesión del usuario (no solo este sid)
    // y se audita el evento de seguridad.
    if (stored?.revokedAt) {
      await this.revokeSessionFamily(tenantId, userId, 'auth.refresh_reuse_detected');
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sesión inválida.' });
    }
    if (!stored || stored.expiresAt.getTime() < Date.now()) {
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sesión expirada.' });
    }

    const matches = await this.passwords.compare(refreshToken, stored.tokenHash);
    if (!matches) {
      // El sid existe y no está revocado, pero el token no coincide: manipulación
      // o reutilización → revoca la familia por seguridad.
      await this.revokeSessionFamily(tenantId, userId, 'auth.refresh_reuse_detected');
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sesión inválida.' });
    }

    const user = await runWithTenant(tenantId, () =>
      this.prisma.db.user.findUnique({ where: { id: userId } }),
    );
    if (!user || !user.isActive) {
      throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Usuario inactivo.' });
    }

    const prepared = await this.prepareSession(user);

    // Rotación atómica: revocar el token usado, crear el nuevo y auditar en una tx.
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.refreshToken.update({ where: { id: sid }, data: { revokedAt: new Date() } });
      await tx.refreshToken.create({
        data: {
          id: prepared.sid,
          tenantId,
          userId: user.id,
          tokenHash: prepared.tokenHash,
          expiresAt: prepared.expiresAt,
        },
      });
      await this.audit.record(
        { action: 'auth.refresh', entity: 'user', entityId: user.id, tenantId, userId: user.id },
        tx,
      );
    });

    return { user, accessToken: prepared.accessToken, refreshToken: prepared.refreshToken };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    try {
      const { tenantId, sub: userId, sid } = await this.tokens.verifyRefresh(refreshToken);
      await this.prisma.withTenant(tenantId, async (tx) => {
        const result = await tx.refreshToken.updateMany({
          where: { id: sid, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        // Audita solo si revocó una sesión activa (evita ruido por doble logout).
        if (result.count > 0) {
          await this.audit.record(
            { action: 'auth.logout', entity: 'user', entityId: userId, tenantId, userId },
            tx,
          );
        }
      });
    } catch {
      // Token inválido/expirado: no hay nada que revocar.
    }
  }

  /**
   * Revoca TODAS las sesiones (refresh tokens) activas del usuario y audita el
   * evento. Se invoca ante señales de reutilización/robo de un refresh token:
   * cierra la familia completa para invalidar cualquier sesión derivada.
   */
  private async revokeSessionFamily(
    tenantId: string,
    userId: string,
    action: string,
  ): Promise<void> {
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({ action, entity: 'user', entityId: userId, tenantId, userId }, tx);
    });
  }

  /** Firma access + refresh y calcula el hash del refresh (sin tocar la BD). */
  private async prepareSession(user: User): Promise<PreparedSession> {
    const sid = randomUUID();
    const refreshToken = await this.tokens.signRefresh({
      sub: user.id,
      tenantId: user.tenantId,
      sid,
    });
    const tokenHash = await this.passwords.hash(refreshToken);
    const expiresAt = new Date(Date.now() + parseDurationToMs(this.config.get('JWT_REFRESH_TTL')));
    const accessToken = await this.tokens.signAccess({
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
    });
    return { sid, accessToken, refreshToken, tokenHash, expiresAt };
  }
}
