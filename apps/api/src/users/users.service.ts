import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { CreateUserInput, ResetUserPasswordInput, UpdateUserInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { Prisma, type User, type UserRole } from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly password: PasswordService,
    private readonly audit: AuditService,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.db.user.findUnique({ where: { id } });
  }

  // El filtro por tenantId es defensa en profundidad; RLS ya aísla por tenant.
  listByTenant(tenantId: string): Promise<User[]> {
    return this.prisma.db.user.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(
    tenantId: string,
    actingUserId: string,
    actorRole: UserRole,
    input: CreateUserInput,
  ): Promise<User> {
    // Anti-escalación: solo un OWNER puede crear otro OWNER.
    if (input.role === 'OWNER' && actorRole !== 'OWNER') {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Solo un dueño puede crear usuarios con rol de dueño.',
      });
    }
    const passwordHash = await this.password.hash(input.password);
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const user = await tx.user.create({
          data: {
            tenantId,
            email: input.email,
            passwordHash,
            firstName: input.firstName,
            lastName: input.lastName,
            role: input.role,
          },
        });
        await this.audit.record(
          { action: 'user.create', entity: 'user', entityId: user.id, userId: actingUserId },
          tx,
        );
        return user;
      });
    } catch (error) {
      throw this.translate(error);
    }
  }

  async update(
    tenantId: string,
    actingUserId: string,
    actorRole: UserRole,
    input: UpdateUserInput,
  ): Promise<User> {
    const target = await this.getUser(tenantId, input.id);
    // Nadie cambia su propio rol (evita auto-escalación y auto-degradación).
    if (input.id === actingUserId && input.role !== target.role) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No puedes cambiar tu propio rol.',
      });
    }
    // Anti-escalación: solo un OWNER puede modificar a un OWNER o promover a OWNER.
    if (actorRole !== 'OWNER' && (target.role === 'OWNER' || input.role === 'OWNER')) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Solo un dueño puede gestionar el rol de dueño.',
      });
    }
    // Evita que el último owner activo se degrade a sí mismo y bloquee el tenant.
    if (target.role === 'OWNER' && input.role !== 'OWNER') {
      await this.assertNotLastOwner(tenantId, target.id);
    }
    return this.prisma.withTenant(tenantId, async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: { firstName: input.firstName, lastName: input.lastName, role: input.role },
      });
      await this.audit.record(
        { action: 'user.update', entity: 'user', entityId: user.id, userId: actingUserId },
        tx,
      );
      return user;
    });
  }

  async setActive(
    tenantId: string,
    actingUserId: string,
    actorRole: UserRole,
    id: string,
    isActive: boolean,
  ): Promise<User> {
    if (id === actingUserId && !isActive) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'No puedes desactivarte a ti mismo.' });
    }
    const target = await this.getUser(tenantId, id);
    this.assertCanManageOwner(target, actorRole);
    if (!isActive && target.role === 'OWNER') {
      await this.assertNotLastOwner(tenantId, target.id);
    }
    return this.prisma.withTenant(tenantId, async (tx) => {
      const user = await tx.user.update({ where: { id: target.id }, data: { isActive } });
      // Al desactivar, corta de inmediato las sesiones vivas del usuario (su
      // próximo refresh ya fallaría por isActive, pero esto no deja huecos).
      if (!isActive) {
        await this.revokeSessions(tx, target.id);
      }
      await this.audit.record(
        {
          action: isActive ? 'user.activate' : 'user.deactivate',
          entity: 'user',
          entityId: user.id,
          userId: actingUserId,
        },
        tx,
      );
      return user;
    });
  }

  async remove(
    tenantId: string,
    actingUserId: string,
    actorRole: UserRole,
    id: string,
  ): Promise<void> {
    if (id === actingUserId) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'No puedes eliminar tu propia cuenta.' });
    }
    const target = await this.getUser(tenantId, id);
    this.assertCanManageOwner(target, actorRole);
    if (target.role === 'OWNER') {
      await this.assertNotLastOwner(tenantId, target.id);
    }
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.user.delete({ where: { id: target.id } });
      await this.audit.record(
        { action: 'user.delete', entity: 'user', entityId: id, userId: actingUserId },
        tx,
      );
    });
  }

  async resetPassword(
    tenantId: string,
    actingUserId: string,
    actorRole: UserRole,
    input: ResetUserPasswordInput,
  ): Promise<void> {
    const target = await this.getUser(tenantId, input.id);
    this.assertCanManageOwner(target, actorRole);
    const passwordHash = await this.password.hash(input.password);
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.user.update({ where: { id: target.id }, data: { passwordHash } });
      // Revoca todas las sesiones vivas: una contraseña robada no sobrevive al reset.
      await this.revokeSessions(tx, target.id);
      // Nunca se registra la contraseña en la auditoría, solo el hecho.
      await this.audit.record(
        {
          action: 'user.reset_password',
          entity: 'user',
          entityId: target.id,
          userId: actingUserId,
        },
        tx,
      );
    });
  }

  /**
   * Revoca (en la misma transacción) todos los refresh tokens vivos de un usuario.
   * Se usa al desactivar o resetear la contraseña: invalida de inmediato cualquier
   * sesión abierta (incluida la de un atacante).
   */
  private revokeSessions(tx: TenantTx, userId: string): Promise<unknown> {
    return tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async getUser(tenantId: string, id: string): Promise<User> {
    const user = await this.prisma.db.user.findFirst({ where: { id, tenantId } });
    if (!user) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Usuario no encontrado.' });
    }
    return user;
  }

  /** Solo un OWNER puede gestionar la cuenta de otro OWNER (anti-escalación). */
  private assertCanManageOwner(target: User, actorRole: UserRole): void {
    if (target.role === 'OWNER' && actorRole !== 'OWNER') {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Solo un dueño puede gestionar la cuenta de un dueño.',
      });
    }
  }

  private async assertNotLastOwner(tenantId: string, excludingUserId: string): Promise<void> {
    const otherOwners = await this.prisma.db.user.count({
      where: { tenantId, role: 'OWNER', isActive: true, id: { not: excludingUserId } },
    });
    if (otherOwners === 0) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Debe quedar al menos un dueño activo en el gimnasio.',
      });
    }
  }

  private translate(error: unknown): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new TRPCError({ code: 'CONFLICT', message: 'Ya existe un usuario con ese correo.' });
    }
    return new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'No se pudo guardar el usuario.',
    });
  }
}
