import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import {
  createUserSchema,
  resetUserPasswordSchema,
  setUserActiveSchema,
  updateUserSchema,
  userIdSchema,
} from '@crm-gym/shared';
import { actionProcedure, protectedProcedure, router } from '../trpc/trpc.js';
import { UsersService } from './users.service.js';
import { toPublicUser } from './user.view.js';

@Injectable()
export class UsersRouter {
  constructor(private readonly users: UsersService) {}

  build() {
    return router({
      // Cualquier usuario autenticado puede consultar su propia sesión.
      whoami: protectedProcedure.query(async ({ ctx }) => {
        const user = await this.users.findById(ctx.user.id);
        if (!user) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Usuario no encontrado.' });
        }
        return toPublicUser(user);
      }),

      // Listar empleados requiere permiso user:read (OWNER/ADMIN). Recepción → 403.
      list: actionProcedure('user:read').query(async ({ ctx }) => {
        const users = await this.users.listByTenant(ctx.user.tenantId);
        return users.map(toPublicUser);
      }),

      create: actionProcedure('user:create')
        .input(createUserSchema)
        .mutation(async ({ ctx, input }) => {
          const user = await this.users.create(
            ctx.user.tenantId,
            ctx.user.id,
            ctx.user.role,
            input,
          );
          return toPublicUser(user);
        }),

      update: actionProcedure('user:update')
        .input(updateUserSchema)
        .mutation(async ({ ctx, input }) => {
          const user = await this.users.update(
            ctx.user.tenantId,
            ctx.user.id,
            ctx.user.role,
            input,
          );
          return toPublicUser(user);
        }),

      setActive: actionProcedure('user:update')
        .input(setUserActiveSchema)
        .mutation(async ({ ctx, input }) => {
          const user = await this.users.setActive(
            ctx.user.tenantId,
            ctx.user.id,
            ctx.user.role,
            input.id,
            input.isActive,
          );
          return toPublicUser(user);
        }),

      resetPassword: actionProcedure('user:update')
        .input(resetUserPasswordSchema)
        .mutation(async ({ ctx, input }) => {
          await this.users.resetPassword(ctx.user.tenantId, ctx.user.id, ctx.user.role, input);
          return { success: true };
        }),

      remove: actionProcedure('user:delete')
        .input(userIdSchema)
        .mutation(async ({ ctx, input }) => {
          await this.users.remove(ctx.user.tenantId, ctx.user.id, ctx.user.role, input.id);
          return { success: true };
        }),
    });
  }
}
