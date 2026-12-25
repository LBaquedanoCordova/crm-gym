import { Injectable } from '@nestjs/common';
import { communicationTrackingSchema, updateTenantSettingsSchema } from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { CommunicationService } from './communication.service.js';

/**
 * Router de comunicación (Fase 3): lista de contacto por `wa.me`, seguimiento de
 * envíos automáticos y settings de mensajería del negocio (owner).
 */
@Injectable()
export class CommunicationRouter {
  constructor(private readonly communication: CommunicationService) {}

  build() {
    return router({
      // Lista de contacto para seguimiento manual (por vencer / morosos / riesgo).
      contactList: actionProcedure('communication:read').query(({ ctx }) =>
        this.communication.contactList(ctx.user.tenantId),
      ),

      // Seguimiento de envíos automáticos (conteos por tipo/estado + recientes).
      tracking: actionProcedure('communication:read')
        .input(communicationTrackingSchema)
        .query(({ ctx, input }) => this.communication.tracking(ctx.user.tenantId, input)),

      // Settings de mensajería del negocio (lectura: owner/admin).
      getSettings: actionProcedure('settings:read').query(({ ctx }) =>
        this.communication.getSettings(ctx.user.tenantId),
      ),

      // Actualización de settings de mensajería (solo owner).
      updateSettings: actionProcedure('settings:update')
        .input(updateTenantSettingsSchema)
        .mutation(({ ctx, input }) =>
          this.communication.updateSettings(ctx.user.tenantId, ctx.user.id, input),
        ),
    });
  }
}
