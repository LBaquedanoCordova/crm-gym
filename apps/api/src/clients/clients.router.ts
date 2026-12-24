import { Injectable } from '@nestjs/common';
import {
  clientCodeSchema,
  clientIdSchema,
  clientSearchSchema,
  createClientSchema,
  updateClientSchema,
} from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { limaToday } from '../common/utils/time.js';
import { ClientsService } from './clients.service.js';
import { toPublicClient, toPublicClientDetail } from './client.view.js';

@Injectable()
export class ClientsRouter {
  constructor(private readonly clients: ClientsService) {}

  build() {
    return router({
      // Búsqueda paginada de clientes (lista con su membresía vigente).
      list: actionProcedure('client:read')
        .input(clientSearchSchema)
        .query(async ({ ctx, input }) => {
          const now = limaToday();
          const result = await this.clients.search(ctx.user.tenantId, input);
          return {
            items: result.items.map((client) => toPublicClient(client, now)),
            total: result.total,
            page: result.page,
            pageSize: result.pageSize,
          };
        }),

      // Ficha del cliente con historial de períodos (por id interno).
      getById: actionProcedure('client:read')
        .input(clientIdSchema)
        .query(async ({ ctx, input }) => {
          const client = await this.clients.getById(ctx.user.tenantId, input.id);
          return toPublicClientDetail(client, limaToday());
        }),

      // Ficha del cliente resuelta por su código corto (C-0001), usado en la URL.
      getByCode: actionProcedure('client:read')
        .input(clientCodeSchema)
        .query(async ({ ctx, input }) => {
          const client = await this.clients.getByCode(ctx.user.tenantId, input.code);
          return toPublicClientDetail(client, limaToday());
        }),

      create: actionProcedure('client:create')
        .input(createClientSchema)
        .mutation(async ({ ctx, input }) => {
          const client = await this.clients.create(ctx.user.tenantId, ctx.user.id, input);
          return toPublicClient(client, limaToday());
        }),

      update: actionProcedure('client:update')
        .input(updateClientSchema)
        .mutation(async ({ ctx, input }) => {
          const client = await this.clients.update(ctx.user.tenantId, ctx.user.id, input);
          return toPublicClient(client, limaToday());
        }),

      // Soft-delete: desactiva (la fila persiste en la BD; se oculta de los listados).
      remove: actionProcedure('client:delete')
        .input(clientIdSchema)
        .mutation(async ({ ctx, input }) => {
          await this.clients.remove(ctx.user.tenantId, ctx.user.id, input.id);
          return { success: true };
        }),

      reactivate: actionProcedure('client:delete')
        .input(clientIdSchema)
        .mutation(async ({ ctx, input }) => {
          const client = await this.clients.reactivate(ctx.user.tenantId, ctx.user.id, input.id);
          return toPublicClient(client, limaToday());
        }),
    });
  }
}
