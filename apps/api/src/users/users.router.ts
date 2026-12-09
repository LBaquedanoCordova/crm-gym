import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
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
    });
  }
}
