import { Injectable, Logger } from '@nestjs/common';
import type { AuditSearchInput } from '@crm-gym/shared';
import { Prisma } from '../prisma/client.js';
import type { AuditLog, User } from '../prisma/client.js';
import { getTenantContext } from '../prisma/tenant-context.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';

export interface AuditInput {
  action: string;
  entity: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  /** Si se omiten, se toman del contexto de tenant (ALS). */
  tenantId?: string;
  userId?: string | null;
}

export type AuditLogWithActor = AuditLog & {
  user: Pick<User, 'firstName' | 'lastName' | 'email'> | null;
};

/**
 * Infra de auditoría transversal (Fase 0). Registra quién hizo qué, cuándo y para
 * qué tenant. La consulta/pantalla de auditoría llega en Fase 1.
 *
 * `record` exige el cliente transaccional `tx` (de `PrismaService.withTenant`):
 * el registro se escribe en la MISMA transacción que la operación auditada, así
 * que ambos commitean o se revierten juntos (atómico, sin huecos ni estado
 * fantasma, y sin que una auditoría pueda tumbar una operación válida).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Consulta paginada del registro de auditoría (Fase 1). Más reciente primero. */
  async list(
    tenantId: string,
    { action, from, to, page, pageSize }: AuditSearchInput,
  ): Promise<{ items: AuditLogWithActor[]; total: number; page: number; pageSize: number }> {
    const where: Prisma.AuditLogWhereInput = {
      tenantId,
      ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.db.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { user: { select: { firstName: true, lastName: true, email: true } } },
      }),
      this.prisma.db.auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async record(input: AuditInput, tx: TenantTx): Promise<void> {
    const context = getTenantContext();
    const tenantId = input.tenantId ?? context?.tenantId;
    if (!tenantId) {
      // Un hueco de auditoría debe ser visible, no silencioso: señala un bug de
      // contexto (operación auditada sin tenant en el ALS ni en el input).
      this.logger.warn(`Auditoría omitida: falta tenantId para la acción "${input.action}".`);
      return;
    }
    const userId = input.userId !== undefined ? input.userId : (context?.userId ?? null);

    await tx.auditLog.create({
      data: {
        tenantId,
        userId,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
      },
    });
  }
}
