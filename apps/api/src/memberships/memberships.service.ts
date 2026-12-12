import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import {
  MAX_FREEZE_DAYS_PER_PERIOD,
  type AssignMembershipInput,
  type FreezeMembershipInput,
  type RenewMembershipInput,
} from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { limaToday } from '../common/utils/time.js';
import { Prisma, type Client, type Membership, type MembershipPlan } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  addDays,
  applyDiscount,
  applyFreeze,
  computeEndDate,
  computeRenewal,
} from './membership-rules.js';

type MembershipWithRelations = Membership & { plan: MembershipPlan; client: Client };

@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Membresías vigentes (ACTIVE/FROZEN) con cliente y plan, para la lista operativa. */
  listActive(tenantId: string): Promise<MembershipWithRelations[]> {
    return this.prisma.db.membership.findMany({
      where: { tenantId, status: { in: ['ACTIVE', 'FROZEN'] } },
      orderBy: { endDate: 'asc' },
      include: { plan: true, client: true },
    });
  }

  async assign(
    tenantId: string,
    userId: string,
    input: AssignMembershipInput,
    canDiscount: boolean,
  ): Promise<Membership> {
    const plan = await this.getActivePlan(tenantId, input.planId);
    await this.ensureClientExists(tenantId, input.clientId);
    this.assertDiscountAllowed(input.discountType, input.discountPercent, canDiscount);

    const startDate = addDays(input.startDate ?? limaToday(), 0);
    const endDate = computeEndDate(startDate, plan.durationDays);
    const priceAgreed = applyDiscount(Number(plan.price), input.discountPercent);

    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const active = await tx.membership.findFirst({
          where: { clientId: input.clientId, status: { in: ['ACTIVE', 'FROZEN'] } },
          select: { id: true },
        });
        if (active) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: 'El cliente ya tiene una membresía activa.',
          });
        }
        const membership = await tx.membership.create({
          data: {
            tenantId,
            clientId: input.clientId,
            planId: plan.id,
            startDate,
            endDate,
            status: 'ACTIVE',
            priceAgreed: new Prisma.Decimal(priceAgreed),
            discountType: input.discountType ?? null,
            discountPercent:
              input.discountPercent == null ? null : new Prisma.Decimal(input.discountPercent),
            frozenDaysUsed: 0,
            createdById: userId,
          },
        });
        await this.audit.record(
          {
            action: 'membership.assign',
            entity: 'membership',
            entityId: membership.id,
            userId,
            metadata: { clientId: input.clientId, planId: plan.id, endDate: endDate.toISOString() },
          },
          tx,
        );
        return membership;
      });
    } catch (error) {
      throw this.translateActiveConflict(error);
    }
  }

  async renew(
    tenantId: string,
    userId: string,
    input: RenewMembershipInput,
    canDiscount: boolean,
  ): Promise<Membership> {
    const membership = await this.getMembership(tenantId, input.membershipId);
    if (membership.status === 'CANCELLED') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No se puede renovar una membresía anulada. Asigna una nueva.',
      });
    }
    const plan = await this.getActivePlan(tenantId, input.planId);
    this.assertDiscountAllowed(input.discountType, input.discountPercent, canDiscount);

    const { endDate } = computeRenewal(membership.endDate, limaToday(), plan.durationDays);
    const priceAgreed = applyDiscount(Number(plan.price), input.discountPercent);

    return this.prisma.withTenant(tenantId, async (tx) => {
      const updated = await tx.membership.update({
        where: { id: membership.id },
        data: {
          planId: plan.id,
          endDate,
          status: 'ACTIVE',
          priceAgreed: new Prisma.Decimal(priceAgreed),
          discountType: input.discountType ?? null,
          discountPercent:
            input.discountPercent == null ? null : new Prisma.Decimal(input.discountPercent),
          frozenDaysUsed: 0, // nuevo período: se reinicia el presupuesto de congelamiento
        },
      });
      await this.audit.record(
        {
          action: 'membership.renew',
          entity: 'membership',
          entityId: updated.id,
          userId,
          metadata: {
            planId: plan.id,
            previousEndDate: membership.endDate.toISOString(),
            newEndDate: endDate.toISOString(),
          },
        },
        tx,
      );
      return updated;
    });
  }

  async freeze(
    tenantId: string,
    userId: string,
    input: FreezeMembershipInput,
  ): Promise<Membership> {
    const membership = await this.getMembership(tenantId, input.membershipId);
    if (membership.status !== 'ACTIVE') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Solo se puede congelar una membresía activa.',
      });
    }

    let result: { newEndDate: Date; frozenDaysUsed: number; frozenUntil: Date };
    try {
      result = applyFreeze(
        membership.endDate,
        input.days,
        membership.frozenDaysUsed,
        MAX_FREEZE_DAYS_PER_PERIOD,
        limaToday(),
      );
    } catch (error) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: error instanceof Error ? error.message : 'Congelamiento inválido.',
      });
    }

    return this.prisma.withTenant(tenantId, async (tx) => {
      const updated = await tx.membership.update({
        where: { id: membership.id },
        data: {
          status: 'FROZEN',
          endDate: result.newEndDate,
          frozenDaysUsed: result.frozenDaysUsed,
          frozenUntil: result.frozenUntil,
        },
      });
      await tx.membershipFreeze.create({
        data: {
          tenantId,
          membershipId: membership.id,
          days: input.days,
          previousEndDate: membership.endDate,
          newEndDate: result.newEndDate,
          createdById: userId,
        },
      });
      await this.audit.record(
        {
          action: 'membership.freeze',
          entity: 'membership',
          entityId: membership.id,
          userId,
          metadata: {
            days: input.days,
            newEndDate: result.newEndDate.toISOString(),
            frozenUntil: result.frozenUntil.toISOString(),
          },
        },
        tx,
      );
      return updated;
    });
  }

  /**
   * Reanuda manualmente una membresía pausada (FROZEN → ACTIVE), limpiando la
   * ventana de pausa. El vencimiento ya quedó extendido al congelar, así que no
   * se recalcula. (La reanudación por fecha ya opera en el estado derivado; esto
   * normaliza el estado almacenado antes de que lo haga el job diario de Fase 3.)
   */
  async resume(tenantId: string, userId: string, membershipId: string): Promise<Membership> {
    const membership = await this.getMembership(tenantId, membershipId);
    if (membership.status !== 'FROZEN') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'La membresía no está congelada.',
      });
    }
    return this.prisma.withTenant(tenantId, async (tx) => {
      const updated = await tx.membership.update({
        where: { id: membership.id },
        data: { status: 'ACTIVE', frozenUntil: null },
      });
      await this.audit.record(
        { action: 'membership.resume', entity: 'membership', entityId: membership.id, userId },
        tx,
      );
      return updated;
    });
  }

  async cancel(tenantId: string, userId: string, membershipId: string): Promise<Membership> {
    const membership = await this.getMembership(tenantId, membershipId);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const updated = await tx.membership.update({
        where: { id: membership.id },
        data: { status: 'CANCELLED' },
      });
      await this.audit.record(
        { action: 'membership.cancel', entity: 'membership', entityId: membership.id, userId },
        tx,
      );
      return updated;
    });
  }

  // --- helpers --------------------------------------------------------------
  private async getActivePlan(tenantId: string, planId: string): Promise<MembershipPlan> {
    const plan = await this.prisma.db.membershipPlan.findFirst({ where: { id: planId, tenantId } });
    if (!plan) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Plan no encontrado.' });
    }
    if (!plan.isActive) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'El plan no está activo.' });
    }
    return plan;
  }

  private async getMembership(tenantId: string, id: string): Promise<Membership> {
    const membership = await this.prisma.db.membership.findFirst({ where: { id, tenantId } });
    if (!membership) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Membresía no encontrada.' });
    }
    return membership;
  }

  private async ensureClientExists(tenantId: string, clientId: string): Promise<void> {
    const client = await this.prisma.db.client.findFirst({
      where: { id: clientId, tenantId },
      select: { id: true },
    });
    if (!client) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Cliente no encontrado.' });
    }
  }

  private assertDiscountAllowed(
    discountType: string | undefined,
    discountPercent: number | undefined,
    canDiscount: boolean,
  ): void {
    const hasDiscount = discountType != null || (discountPercent != null && discountPercent > 0);
    if (hasDiscount && !canDiscount) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'No tienes permiso para aplicar descuentos.',
      });
    }
  }

  private translateActiveConflict(error: unknown): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new TRPCError({
        code: 'CONFLICT',
        message: 'El cliente ya tiene una membresía activa.',
      });
    }
    return new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'No se pudo asignar la membresía.',
    });
  }
}
