import { Injectable } from '@nestjs/common';
import { updateModulesSchema } from '@crm-gym/shared';
import { actionProcedure, protectedProcedure, router } from '../trpc/trpc.js';
import { ModulesService } from './modules.service.js';

/**
 * Router de plataforma (Fase 4): activación de módulos opcionales por negocio.
 * `modules.active` lo consulta cualquier rol autenticado (gating de nav/feature en el
 * front); `modules.update` es solo owner (`settings:update`).
 */
@Injectable()
export class PlatformRouter {
  constructor(private readonly modules: ModulesService) {}

  build() {
    return router({
      modules: router({
        active: protectedProcedure.query(({ ctx }) => this.modules.active(ctx.user.tenantId)),

        update: actionProcedure('settings:update')
          .input(updateModulesSchema)
          .mutation(({ ctx, input }) => this.modules.update(ctx.user.tenantId, ctx.user.id, input)),
      }),
    });
  }
}
