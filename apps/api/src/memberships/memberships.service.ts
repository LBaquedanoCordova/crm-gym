import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import {
  MAX_FREEZE_DAYS_PER_PERIOD,
  MIN_DAYS_TO_FREEZE,
  type AssignMembershipInput,
  type DiscountType,
  type FreezeMembershipInput,
  type RenewMembershipInput,
} from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { limaToday } from '../common/utils/time.js';
import { Prisma, type Client, type Membership, type MembershipPlan } from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';
import {
  applyDiscount,
  applyFreeze,
  canFreeze,
  computeEndDate,
  computeRenewal,
  reconcileResume,
} from './membership-rules.js';

type MembershipWithRelations = Membership & { plan: MembershipPlan; client: Client };

/** Datos calculados (pre-transacción) para asignar una membresía. */
export interface PreparedAssign {
  plan: MembershipPlan;
  clientId: string;
  startDate: Date;
  endDate: Date;
  priceAgreed: number;
  discountType: DiscountType | null;
  discountPercent: number | null;
}

/** Datos calculados (pre-transacción) para renovar una membresía. */
export interface PreparedRenew {
  membership: Membership;
  plan: MembershipPlan;
  startDate: Date;
  endDate: Date;
  priceAgreed: number;
  discountType: DiscountType | null;
  discountPercent: number | null;
  /**
   * Reconciliación de una pausa abierta al renovar una membresía CONGELADA: se
   * cierra el congelamiento devolviendo los días no usados (el nuevo período ya
   * encadena desde el vencimiento reconciliado). Ausente si no estaba congelada.
   */
  freezeReconcile?: {
    freezeId: string;
    effectiveDays: number;
    newEndDate: Date;
  };
}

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
    const prepared = await this.prepareAssign(tenantId, input, canDiscount);
    try {
      return await this.prisma.withTenant(tenantId, (tx) =>
        this.assignTx(tx, tenantId, userId, prepared),
      );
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
    const prepared = await this.prepareRenew(tenantId, input, canDiscount);
    return this.prisma.withTenant(tenantId, (tx) => this.renewTx(tx, tenantId, userId, prepared));
  }

  // --- Variantes transaccionales (compartidas con el cobro atómico) ---------

  /** Validación y cálculo previos a asignar (sin tocar la BD de forma atómica). */
  async prepareAssign(
    tenantId: string,
    input: AssignMembershipInput,
    canDiscount: boolean,
  ): Promise<PreparedAssign> {
    const plan = await this.getActivePlan(tenantId, input.planId);
    await this.ensureClientExists(tenantId, input.clientId);
    this.assertDiscountAllowed(input.discountType, input.discountPercent, canDiscount);

    // Sin backdating: el inicio es siempre hoy (día del cobro).
    const startDate = limaToday();
    const endDate = computeEndDate(startDate, plan.durationUnit, plan.durationValue);
    const priceAgreed = applyDiscount(Number(plan.price), input.discountPercent);
    return {
      plan,
      clientId: input.clientId,
      startDate,
      endDate,
      priceAgreed,
      discountType: input.discountType ?? null,
      discountPercent: input.discountPercent ?? null,
    };
  }

  /**
   * Crea la membresía dentro de una transacción provista (reforzando "una sola
   * activa por cliente") y audita en la misma tx. Lo usan tanto `assign` como el
   * cobro atómico (`PaymentsService.collect`).
   */
  async assignTx(
    tx: TenantTx,
    tenantId: string,
    userId: string,
    prepared: PreparedAssign,
  ): Promise<Membership> {
    const active = await tx.membership.findFirst({
      where: { clientId: prepared.clientId, status: { in: ['ACTIVE', 'FROZEN'] } },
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
        clientId: prepared.clientId,
        planId: prepared.plan.id,
        startDate: prepared.startDate,
        endDate: prepared.endDate,
        status: 'ACTIVE',
        priceAgreed: new Prisma.Decimal(prepared.priceAgreed),
        discountType: prepared.discountType,
        discountPercent:
          prepared.discountPercent == null ? null : new Prisma.Decimal(prepared.discountPercent),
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
        metadata: {
          clientId: prepared.clientId,
          planId: prepared.plan.id,
          endDate: prepared.endDate.toISOString(),
        },
      },
      tx,
    );
    return membership;
  }

  /** Validación y cálculo previos a renovar. */
  async prepareRenew(
    tenantId: string,
    input: RenewMembershipInput,
    canDiscount: boolean,
  ): Promise<PreparedRenew> {
    const membership = await this.getMembership(tenantId, input.membershipId);
    if (membership.status === 'CANCELLED') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No se puede renovar una membresía anulada. Asigna una nueva.',
      });
    }
    const plan = await this.getActivePlan(tenantId, input.planId);
    this.assertDiscountAllowed(input.discountType, input.discountPercent, canDiscount);

    const now = limaToday();

    // Si la membresía está congelada, se reconcilia primero (devolviendo los días
    // de pausa no usados) y el nuevo período encadena desde el vencimiento
    // reconciliado, no desde el extendido. Ver reconcileResume / modelo unificado.
    let baseEndDate = membership.endDate;
    let freezeReconcile: PreparedRenew['freezeReconcile'];
    if (membership.status === 'FROZEN') {
      const openFreeze = await this.findOpenFreeze(tenantId, membership.id);
      if (openFreeze) {
        const reconciled = reconcileResume(
          membership.endDate,
          membership.frozenDaysUsed,
          openFreeze.days,
          openFreeze.startDate,
          now,
        );
        baseEndDate = reconciled.newEndDate;
        freezeReconcile = {
          freezeId: openFreeze.id,
          effectiveDays: reconciled.effectiveDays,
          newEndDate: reconciled.newEndDate,
        };
      }
    }

    const { startDate, endDate } = computeRenewal(
      baseEndDate,
      now,
      plan.durationUnit,
      plan.durationValue,
    );
    const priceAgreed = applyDiscount(Number(plan.price), input.discountPercent);
    return {
      membership,
      plan,
      startDate,
      endDate,
      priceAgreed,
      discountType: input.discountType ?? null,
      discountPercent: input.discountPercent ?? null,
      freezeReconcile,
    };
  }

  /** Renueva dentro de una transacción provista y audita en la misma tx. */
  async renewTx(
    tx: TenantTx,
    _tenantId: string,
    userId: string,
    prepared: PreparedRenew,
  ): Promise<Membership> {
    // Cierra la pausa abierta al renovar una membresía congelada (historial fiel).
    if (prepared.freezeReconcile) {
      await tx.membershipFreeze.update({
        where: { id: prepared.freezeReconcile.freezeId },
        data: {
          resumedAt: limaToday(),
          effectiveDays: prepared.freezeReconcile.effectiveDays,
          newEndDate: prepared.freezeReconcile.newEndDate,
        },
      });
    }

    const updated = await tx.membership.update({
      where: { id: prepared.membership.id },
      data: {
        planId: prepared.plan.id,
        startDate: prepared.startDate,
        endDate: prepared.endDate,
        status: 'ACTIVE',
        priceAgreed: new Prisma.Decimal(prepared.priceAgreed),
        discountType: prepared.discountType,
        discountPercent:
          prepared.discountPercent == null ? null : new Prisma.Decimal(prepared.discountPercent),
        frozenDaysUsed: 0, // nuevo período: se reinicia el presupuesto de congelamiento
        frozenUntil: null, // si venía congelada, la pausa queda cerrada
      },
    });
    await this.audit.record(
      {
        action: 'membership.renew',
        entity: 'membership',
        entityId: updated.id,
        userId,
        metadata: {
          planId: prepared.plan.id,
          previousEndDate: prepared.membership.endDate.toISOString(),
          newEndDate: prepared.endDate.toISOString(),
        },
      },
      tx,
    );
    return updated;
  }

  async freeze(
    tenantId: string,
    userId: string,
    input: FreezeMembershipInput,
  ): Promise<Membership> {
    const membership = await this.getMembership(tenantId, input.membershipId);
    const today = limaToday();
    if (!canFreeze(today, membership.endDate, membership.status, MIN_DAYS_TO_FREEZE)) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: `Solo se puede congelar una membresía vigente con al menos ${MIN_DAYS_TO_FREEZE} días restantes.`,
      });
    }

    let result: { newEndDate: Date; frozenDaysUsed: number; frozenUntil: Date };
    try {
      result = applyFreeze(
        membership.endDate,
        input.days,
        membership.frozenDaysUsed,
        MAX_FREEZE_DAYS_PER_PERIOD,
        today,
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
          startDate: today,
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
   * Reanuda manualmente una membresía pausada (FROZEN → ACTIVE) y RECONCILIA: se
   * cuentan solo los días realmente pausados (`now − startDate` de la pausa) y se
   * DEVUELVEN los no usados, tanto al vencimiento como al presupuesto del período
   * (reanudar el mismo día ⇒ el vencimiento vuelve al original). Si no hay un
   * registro de pausa abierto (legado), solo se normaliza el estado. Todo en una
   * sola transacción. Ver reconcileResume / modelo unificado.
   */
  async resume(tenantId: string, userId: string, membershipId: string): Promise<Membership> {
    const membership = await this.getMembership(tenantId, membershipId);
    if (membership.status !== 'FROZEN') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'La membresía no está congelada.',
      });
    }
    const now = limaToday();
    const openFreeze = await this.findOpenFreeze(tenantId, membership.id);
    const reconciled = openFreeze
      ? reconcileResume(
          membership.endDate,
          membership.frozenDaysUsed,
          openFreeze.days,
          openFreeze.startDate,
          now,
        )
      : null;

    return this.prisma.withTenant(tenantId, async (tx) => {
      const updated = await tx.membership.update({
        where: { id: membership.id },
        data: reconciled
          ? {
              status: 'ACTIVE',
              frozenUntil: null,
              endDate: reconciled.newEndDate,
              frozenDaysUsed: reconciled.frozenDaysUsed,
            }
          : { status: 'ACTIVE', frozenUntil: null },
      });
      if (openFreeze && reconciled) {
        await tx.membershipFreeze.update({
          where: { id: openFreeze.id },
          data: {
            resumedAt: now,
            effectiveDays: reconciled.effectiveDays,
            newEndDate: reconciled.newEndDate,
          },
        });
      }
      await this.audit.record(
        {
          action: 'membership.resume',
          entity: 'membership',
          entityId: membership.id,
          userId,
          ...(reconciled
            ? {
                metadata: {
                  effectiveDays: reconciled.effectiveDays,
                  newEndDate: reconciled.newEndDate.toISOString(),
                },
              }
            : {}),
        },
        tx,
      );
      return updated;
    });
  }

  /** Último congelamiento abierto (sin reanudar) de una membresía, para reconciliar. */
  private findOpenFreeze(tenantId: string, membershipId: string) {
    return this.prisma.db.membershipFreeze.findFirst({
      where: { tenantId, membershipId, resumedAt: null },
      orderBy: { createdAt: 'desc' },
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
