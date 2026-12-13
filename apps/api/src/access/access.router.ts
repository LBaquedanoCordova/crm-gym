import { Injectable } from '@nestjs/common';
import {
  accessLookupSchema,
  attendanceStatsSchema,
  checkinSchema,
  clientIdSchema,
} from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { AccessService } from './access.service.js';
import { toAttendanceView } from './attendance.view.js';

@Injectable()
export class AccessRouter {
  constructor(private readonly access: AccessService) {}

  build() {
    return router({
      // Validación de vigencia por búsqueda manual (cliente ya seleccionado).
      candidate: actionProcedure('access:read')
        .input(clientIdSchema)
        .query(({ ctx, input }) => this.access.candidate(ctx.user.tenantId, input.id)),

      // Validación por código de acceso (QR / lector tipo teclado).
      lookup: actionProcedure('access:read')
        .input(accessLookupSchema)
        .query(({ ctx, input }) => this.access.lookup(ctx.user.tenantId, input.accessCode)),

      // Registro de asistencia (recepción decide ante alerta de gracia/vencido).
      checkin: actionProcedure('access:checkin')
        .input(checkinSchema)
        .mutation(async ({ ctx, input }) => {
          const { candidate, attendance } = await this.access.checkin(
            ctx.user.tenantId,
            ctx.user.id,
            input,
          );
          return { decision: candidate.decision, attendance: toAttendanceView(attendance) };
        }),

      // Asistencias de hoy.
      recent: actionProcedure('access:read').query(async ({ ctx }) => {
        const items = await this.access.recentCheckins(ctx.user.tenantId);
        return items.map(toAttendanceView);
      }),

      // Historial de asistencias de un cliente (ficha).
      byClient: actionProcedure('access:read')
        .input(clientIdSchema)
        .query(async ({ ctx, input }) => {
          const items = await this.access.attendanceByClient(ctx.user.tenantId, input.id);
          return items.map(toAttendanceView);
        }),

      // Listas de seguimiento: por vencer, morosos y riesgo de abandono.
      followUp: actionProcedure('attendance:read').query(({ ctx }) =>
        this.access.followUp(ctx.user.tenantId),
      ),

      // Estadísticas de asistencia (horas pico, frecuencia por día).
      stats: actionProcedure('attendance:read')
        .input(attendanceStatsSchema)
        .query(({ ctx, input }) => this.access.stats(ctx.user.tenantId, input)),
    });
  }
}
