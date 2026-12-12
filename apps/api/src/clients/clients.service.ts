import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { ClientSearchInput, CreateClientInput, UpdateClientInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { Prisma, type Client, type Membership, type MembershipPlan } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type MembershipWithPlan = Membership & { plan: MembershipPlan };
export type ClientWithCurrentMembership = Client & { memberships: MembershipWithPlan[] };
export type ClientWithHistory = Client & { memberships: MembershipWithPlan[] };

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Búsqueda paginada por nombre o documento. Incluye la membresía vigente. */
  async search(
    tenantId: string,
    { query, page, pageSize, includeInactive }: ClientSearchInput,
  ): Promise<{
    items: ClientWithCurrentMembership[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const where: Prisma.ClientWhereInput = {
      tenantId,
      // Soft-delete: los clientes desactivados se ocultan salvo que se pidan.
      ...(includeInactive ? {} : { isActive: true }),
      ...(query
        ? {
            OR: [
              { firstName: { contains: query, mode: 'insensitive' } },
              { lastName: { contains: query, mode: 'insensitive' } },
              { documentNumber: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.db.client.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          memberships: {
            where: { status: { in: ['ACTIVE', 'FROZEN'] } },
            include: { plan: true },
            take: 1,
          },
        },
      }),
      this.prisma.db.client.count({ where }),
    ]);

    return { items, total, page, pageSize };
  }

  /** Ficha del cliente con el historial completo de membresías. */
  async getById(tenantId: string, id: string): Promise<ClientWithHistory> {
    const client = await this.prisma.db.client.findFirst({
      where: { id, tenantId },
      include: {
        memberships: { orderBy: { createdAt: 'desc' }, include: { plan: true } },
      },
    });
    if (!client) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Cliente no encontrado.' });
    }
    return client;
  }

  async create(tenantId: string, userId: string, input: CreateClientInput): Promise<Client> {
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const client = await tx.client.create({
          data: {
            tenantId,
            firstName: input.firstName,
            lastName: input.lastName,
            documentType: input.documentType,
            documentNumber: input.documentNumber,
            phone: input.phone ?? null,
            email: input.email ?? null,
            birthDate: input.birthDate ?? null,
            accessCode: randomUUID(),
          },
        });
        await this.audit.record(
          { action: 'client.create', entity: 'client', entityId: client.id, userId },
          tx,
        );
        return client;
      });
    } catch (error) {
      throw this.translateWriteError(error);
    }
  }

  async update(tenantId: string, userId: string, input: UpdateClientInput): Promise<Client> {
    await this.ensureExists(tenantId, input.id);
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const client = await tx.client.update({
          where: { id: input.id },
          data: {
            firstName: input.firstName,
            lastName: input.lastName,
            documentType: input.documentType,
            documentNumber: input.documentNumber,
            phone: input.phone ?? null,
            email: input.email ?? null,
            birthDate: input.birthDate ?? null,
            ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
          },
        });
        await this.audit.record(
          { action: 'client.update', entity: 'client', entityId: client.id, userId },
          tx,
        );
        return client;
      });
    } catch (error) {
      throw this.translateWriteError(error);
    }
  }

  /**
   * Soft-delete: desactiva al cliente (isActive=false). La fila y todo su
   * historial (membresías, y a futuro pagos) permanecen en la BD; los listados lo
   * ocultan por defecto. Reversible con `reactivate`. No se hace borrado físico
   * para no perder el historial por cascada.
   */
  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    await this.ensureExists(tenantId, id);
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.client.update({ where: { id }, data: { isActive: false } });
      await this.audit.record(
        { action: 'client.deactivate', entity: 'client', entityId: id, userId },
        tx,
      );
    });
  }

  /** Reactiva un cliente previamente desactivado (isActive=true). */
  async reactivate(tenantId: string, userId: string, id: string): Promise<Client> {
    await this.ensureExists(tenantId, id);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const client = await tx.client.update({ where: { id }, data: { isActive: true } });
      await this.audit.record(
        { action: 'client.reactivate', entity: 'client', entityId: id, userId },
        tx,
      );
      return client;
    });
  }

  private async ensureExists(tenantId: string, id: string): Promise<void> {
    const found = await this.prisma.db.client.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!found) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Cliente no encontrado.' });
    }
  }

  private translateWriteError(error: unknown): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new TRPCError({
        code: 'CONFLICT',
        message: 'Ya existe un cliente con ese documento.',
      });
    }
    return new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'No se pudo guardar el cliente.',
    });
  }
}
