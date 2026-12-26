import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { ClientSearchInput, CreateClientInput, UpdateClientInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { CommunicationService } from '../communication/communication.service.js';
import {
  Prisma,
  type Client,
  type Membership,
  type MembershipPlan,
  type Payment,
} from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';

type MembershipWithPlan = Membership & { plan: MembershipPlan };
type PaymentWithPlan = Payment & { plan: Pick<MembershipPlan, 'name'> | null };
export type ClientWithCurrentMembership = Client & { memberships: MembershipWithPlan[] };
export type ClientWithHistory = Client & {
  memberships: MembershipWithPlan[];
  payments: PaymentWithPlan[];
};

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communication: CommunicationService,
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

  /** Ficha del cliente: membresía actual + historial de períodos (desde pagos). */
  getById(tenantId: string, id: string): Promise<ClientWithHistory> {
    return this.findDetailOrThrow({ id, tenantId });
  }

  /** Ficha del cliente resuelta por su código corto por negocio (p. ej. C-0001). */
  getByCode(tenantId: string, code: string): Promise<ClientWithHistory> {
    return this.findDetailOrThrow({ tenantId, code });
  }

  private async findDetailOrThrow(where: Prisma.ClientWhereInput): Promise<ClientWithHistory> {
    const client = await this.prisma.db.client.findFirst({
      where,
      include: {
        // "Actual" = la última (por inicio) no anulada.
        memberships: {
          orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
          include: { plan: true },
        },
        // "Historial" = un período por cobro COMPLETED (sincronizado con pagos).
        payments: {
          where: { status: 'COMPLETED' },
          orderBy: { createdAt: 'desc' },
          include: { plan: { select: { name: true } } },
        },
      },
    });
    if (!client) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Cliente no encontrado.' });
    }
    return client;
  }

  async create(tenantId: string, userId: string, input: CreateClientInput): Promise<Client> {
    // Outbox: la bienvenida se inserta en la misma tx que el alta; el id a publicar
    // se captura para disparar el envío asíncrono DESPUÉS del commit (sin bloquear).
    let welcomeMessageId: string | null = null;
    try {
      const client = await this.prisma.withTenant(tenantId, async (tx) => {
        const code = await this.nextClientCode(tx, tenantId);
        const created = await tx.client.create({
          data: {
            tenantId,
            code,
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
          { action: 'client.create', entity: 'client', entityId: created.id, userId },
          tx,
        );
        welcomeMessageId = await this.communication.enqueueWelcome(tx, tenantId, created.id);
        return created;
      });
      if (welcomeMessageId) await this.communication.publishSend(tenantId, welcomeMessageId);
      return client;
    } catch (error) {
      throw this.translateWriteError(error);
    }
  }

  async update(tenantId: string, userId: string, input: UpdateClientInput): Promise<Client> {
    await this.ensureExists(tenantId, input.id);
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        // El documento (tipo/número) es INMUTABLE: no se incluye en la edición.
        const client = await tx.client.update({
          where: { id: input.id },
          data: {
            firstName: input.firstName,
            lastName: input.lastName,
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

  /**
   * Siguiente código corto del cliente para el tenant (C-0001, C-0002, …). Toma el
   * mayor sufijo numérico existente y suma 1 (el *padding* a 4 dígitos mantiene el
   * orden lexicográfico). Corre dentro de la tx de creación; una colisión por
   * concurrencia la frena el índice único (tenant_id, code).
   */
  private async nextClientCode(tx: TenantTx, tenantId: string): Promise<string> {
    const last = await tx.client.findFirst({
      where: { tenantId },
      orderBy: { code: 'desc' },
      select: { code: true },
    });
    const lastNumber = last ? Number.parseInt(last.code.replace(/^\D+/, ''), 10) || 0 : 0;
    return `C-${String(lastNumber + 1).padStart(4, '0')}`;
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
      const target = String(error.meta?.target ?? '');
      // Colisión del correlativo de código por concurrencia: reintentar resuelve.
      if (target.includes('code')) {
        return new TRPCError({
          code: 'CONFLICT',
          message: 'No se pudo asignar el código del cliente. Reintenta.',
        });
      }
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
