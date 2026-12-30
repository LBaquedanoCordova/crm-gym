import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { AdjustStockInput, CreateProductInput, UpdateProductInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { ModulesService } from '../platform/modules.service.js';
import { Prisma, type Product } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveAdjustedStock, InventoryRuleError } from './inventory-rules.js';

/**
 * Catálogo de productos (Fase 4, módulo Inventory). CRUD gestionado por owner/admin
 * (eliminar = desactivar, solo owner); el stock inicial se fija al crear y se ajusta
 * con `adjustStock` (auditado). Toda escritura exige el módulo activo (guard de
 * `ModulesService`) además del RBAC, y es atómica con su auditoría (`withTenant`).
 */
@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly modules: ModulesService,
  ) {}

  async list(tenantId: string): Promise<Product[]> {
    // Lectura gateada por módulo (defensa en profundidad): con Inventario apagado la API
    // no devuelve el catálogo, aunque el RBAC del rol lo permita.
    await this.modules.requireEnabled(tenantId, 'inventory');
    return this.prisma.db.product.findMany({
      where: { tenantId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      // Cota defensiva: a escala gimnasio el catálogo es pequeño; evita una
      // respuesta sin límite si algún negocio acumula muchos productos.
      take: 1000,
    });
  }

  /**
   * Alta de producto. Si ya existe uno DESACTIVADO con el mismo nombre, lo REACTIVA y
   * actualiza precio/stock/umbral (preserva el historial de ventas: una sola fila por
   * nombre). Si existe uno ACTIVO con el mismo nombre, es conflicto.
   */
  async create(tenantId: string, userId: string, input: CreateProductInput): Promise<Product> {
    await this.modules.requireEnabled(tenantId, 'inventory');
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const existing = await tx.product.findFirst({ where: { tenantId, name: input.name } });
        if (existing && !existing.isActive) {
          const product = await tx.product.update({
            where: { id: existing.id },
            data: {
              price: new Prisma.Decimal(input.price),
              stock: input.stock,
              lowStockThreshold: input.lowStockThreshold,
              isActive: true,
            },
          });
          await this.audit.record(
            {
              action: 'product.reactivate',
              entity: 'product',
              entityId: product.id,
              userId,
              metadata: { name: input.name, stock: input.stock },
            },
            tx,
          );
          return product;
        }

        const product = await tx.product.create({
          data: {
            tenantId,
            name: input.name,
            price: new Prisma.Decimal(input.price),
            stock: input.stock,
            lowStockThreshold: input.lowStockThreshold,
            isActive: input.isActive,
          },
        });
        await this.audit.record(
          { action: 'product.create', entity: 'product', entityId: product.id, userId },
          tx,
        );
        return product;
      });
    } catch (error) {
      throw this.translate(error, 'Ya existe un producto activo con ese nombre.');
    }
  }

  async update(tenantId: string, userId: string, input: UpdateProductInput): Promise<Product> {
    await this.modules.requireEnabled(tenantId, 'inventory');
    await this.ensureExists(tenantId, input.id);
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const product = await tx.product.update({
          where: { id: input.id },
          data: {
            name: input.name,
            price: new Prisma.Decimal(input.price),
            // El stock NO se toca aquí (ver updateProductSchema): se mueve por adjustStock
            // o por venta/anulación, siempre auditado.
            lowStockThreshold: input.lowStockThreshold,
            isActive: input.isActive,
          },
        });
        await this.audit.record(
          { action: 'product.update', entity: 'product', entityId: product.id, userId },
          tx,
        );
        return product;
      });
    } catch (error) {
      throw this.translate(error, 'Ya existe un producto con ese nombre.');
    }
  }

  /** Ajuste manual de stock (reposición/corrección), auditado. */
  async adjustStock(tenantId: string, userId: string, input: AdjustStockInput): Promise<Product> {
    await this.modules.requireEnabled(tenantId, 'inventory');
    const current = await this.ensureExists(tenantId, input.id);
    // Validación temprana con el valor leído (mensaje claro); el guard autoritativo es el
    // predicado atómico de abajo.
    try {
      resolveAdjustedStock(input.mode, current.stock, input.quantity);
    } catch (error) {
      if (error instanceof InventoryRuleError) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
      }
      throw error;
    }
    return this.prisma.withTenant(tenantId, async (tx) => {
      let product: Product;
      if (input.mode === 'ADD') {
        // Incremento ATÓMICO anti-carrera: el predicado `stock >= -quantity` (cuando el
        // delta es negativo) evita dejar el stock negativo, y dos ajustes ADD concurrentes
        // se suman (antes el read-modify-write perdía uno: +5 y +5 sobre 10 daban 15).
        const res = await tx.product.updateMany({
          where: { id: input.id, tenantId, stock: { gte: Math.max(0, -input.quantity) } },
          data: { stock: { increment: input.quantity } },
        });
        if (res.count !== 1) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'El ajuste dejaría el stock en negativo.',
          });
        }
        product = await tx.product.findUniqueOrThrow({ where: { id: input.id } });
      } else {
        // SET fija el valor absoluto (last-write-wins, aceptable para una corrección manual).
        product = await tx.product.update({
          where: { id: input.id },
          data: { stock: input.quantity },
        });
      }
      await this.audit.record(
        {
          action: 'product.adjustStock',
          entity: 'product',
          entityId: product.id,
          userId,
          metadata: {
            mode: input.mode,
            quantity: input.quantity,
            from: current.stock,
            to: product.stock,
            reason: input.reason ?? null,
          },
        },
        tx,
      );
      return product;
    });
  }

  /** Eliminar = soft-delete (desactivar), preservando el historial de ventas. */
  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    await this.modules.requireEnabled(tenantId, 'inventory');
    await this.ensureExists(tenantId, id);
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.product.update({ where: { id }, data: { isActive: false } });
      await this.audit.record(
        { action: 'product.deactivate', entity: 'product', entityId: id, userId },
        tx,
      );
    });
  }

  private async ensureExists(tenantId: string, id: string): Promise<Product> {
    const found = await this.prisma.db.product.findFirst({ where: { id, tenantId } });
    if (!found) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Producto no encontrado.' });
    }
    return found;
  }

  private translate(error: unknown, conflictMessage: string): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new TRPCError({ code: 'CONFLICT', message: conflictMessage });
    }
    return new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'No se pudo guardar el producto.',
    });
  }
}
