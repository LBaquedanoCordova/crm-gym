import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { CreatePlanInput, UpdatePlanInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { Prisma, type MembershipPlan } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(tenantId: string): Promise<MembershipPlan[]> {
    return this.prisma.db.membershipPlan.findMany({
      where: { tenantId },
      orderBy: [{ isActive: 'desc' }, { durationValue: 'asc' }, { name: 'asc' }],
    });
  }

  async create(tenantId: string, userId: string, input: CreatePlanInput): Promise<MembershipPlan> {
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const plan = await tx.membershipPlan.create({
          data: {
            tenantId,
            name: input.name,
            kind: input.kind,
            durationUnit: input.durationUnit,
            durationValue: input.durationValue,
            price: new Prisma.Decimal(input.price),
            isActive: input.isActive,
          },
        });
        await this.audit.record(
          { action: 'plan.create', entity: 'membership_plan', entityId: plan.id, userId },
          tx,
        );
        return plan;
      });
    } catch (error) {
      throw this.translate(error, 'Ya existe un plan con ese nombre.');
    }
  }

  async update(tenantId: string, userId: string, input: UpdatePlanInput): Promise<MembershipPlan> {
    await this.ensureExists(tenantId, input.id);
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const plan = await tx.membershipPlan.update({
          where: { id: input.id },
          data: {
            name: input.name,
            kind: input.kind,
            durationUnit: input.durationUnit,
            durationValue: input.durationValue,
            price: new Prisma.Decimal(input.price),
            isActive: input.isActive,
          },
        });
        await this.audit.record(
          { action: 'plan.update', entity: 'membership_plan', entityId: plan.id, userId },
          tx,
        );
        return plan;
      });
    } catch (error) {
      throw this.translate(error, 'Ya existe un plan con ese nombre.');
    }
  }

  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    await this.ensureExists(tenantId, id);
    try {
      await this.prisma.withTenant(tenantId, async (tx) => {
        await tx.membershipPlan.delete({ where: { id } });
        await this.audit.record(
          { action: 'plan.delete', entity: 'membership_plan', entityId: id, userId },
          tx,
        );
      });
    } catch (error) {
      // onDelete: Restrict → no se puede borrar un plan con membresías asociadas.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new TRPCError({
          code: 'CONFLICT',
          message:
            'No se puede eliminar un plan con membresías asociadas. Desactívalo en su lugar.',
        });
      }
      throw error;
    }
  }

  private async ensureExists(tenantId: string, id: string): Promise<void> {
    const found = await this.prisma.db.membershipPlan.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!found) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Plan no encontrado.' });
    }
  }

  private translate(error: unknown, conflictMessage: string): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new TRPCError({ code: 'CONFLICT', message: conflictMessage });
    }
    return new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'No se pudo guardar el plan.' });
  }
}
