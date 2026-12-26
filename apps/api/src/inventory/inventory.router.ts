import { Injectable } from '@nestjs/common';
import {
  adjustStockSchema,
  clientIdSchema,
  createProductSchema,
  productIdSchema,
  sellProductsSchema,
  updateProductSchema,
  voidSaleSchema,
} from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { ProductsService } from './products.service.js';
import { SalesService } from './sales.service.js';
import { toProductView } from './inventory.view.js';

/**
 * Router de inventario (Fase 4, módulo Inventory). Catálogo de productos (gestión
 * owner/admin; eliminar = desactivar, solo owner) y venta en caja (owner/admin/
 * recepción). Todas las operaciones exigen además el módulo activo (guard en el
 * servicio) — un módulo desactivado falla `PRECONDITION_FAILED`.
 */
@Injectable()
export class InventoryRouter {
  constructor(
    private readonly products: ProductsService,
    private readonly sales: SalesService,
  ) {}

  build() {
    return router({
      products: router({
        list: actionProcedure('product:read').query(async ({ ctx }) => {
          const items = await this.products.list(ctx.user.tenantId);
          return items.map(toProductView);
        }),

        create: actionProcedure('product:create')
          .input(createProductSchema)
          .mutation(async ({ ctx, input }) => {
            const product = await this.products.create(ctx.user.tenantId, ctx.user.id, input);
            return toProductView(product);
          }),

        update: actionProcedure('product:update')
          .input(updateProductSchema)
          .mutation(async ({ ctx, input }) => {
            const product = await this.products.update(ctx.user.tenantId, ctx.user.id, input);
            return toProductView(product);
          }),

        adjustStock: actionProcedure('product:update')
          .input(adjustStockSchema)
          .mutation(async ({ ctx, input }) => {
            const product = await this.products.adjustStock(ctx.user.tenantId, ctx.user.id, input);
            return toProductView(product);
          }),

        remove: actionProcedure('product:delete')
          .input(productIdSchema)
          .mutation(({ ctx, input }) =>
            this.products.remove(ctx.user.tenantId, ctx.user.id, input.id),
          ),
      }),

      // Venta en caja (descuenta stock, registra pago + recibo, encola boleta).
      sell: actionProcedure('product:sell')
        .input(sellProductsSchema)
        .mutation(({ ctx, input }) => this.sales.sell(ctx.user.tenantId, ctx.user.id, input)),

      // Anulación de una venta del turno abierto (owner/admin): restaura stock.
      void: actionProcedure('product:update')
        .input(voidSaleSchema)
        .mutation(({ ctx, input }) => this.sales.void(ctx.user.tenantId, ctx.user.id, input)),

      // Historial de ventas de un cliente (para la ficha).
      salesByClient: actionProcedure('product:read')
        .input(clientIdSchema)
        .query(({ ctx, input }) => this.sales.byClient(ctx.user.tenantId, input.id)),
    });
  }
}
