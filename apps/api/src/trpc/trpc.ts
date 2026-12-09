import { initTRPC, TRPCError } from '@trpc/server';
import { UserRole } from '../prisma/client.js';
import superjson from 'superjson';
import { ZodError } from 'zod';
import type { TrpcContext } from './context.js';
import { can, type Action } from '../common/authz/permissions.js';

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        // Errores de validación Zod aplanados para el cliente; nunca stack traces.
        zodError: error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const router = t.router;
export const mergeRouters = t.mergeRouters;

/** Sin auth. Solo login/refresh/logout y salud-equivalentes. */
export const publicProcedure = t.procedure;

/** Exige sesión válida. Lanza UNAUTHORIZED (401) si no hay usuario. */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Autenticación requerida.' });
  }
  return next({ ctx: { user: ctx.user } });
});

/** Exige que el rol esté entre los permitidos. Lanza FORBIDDEN (403) si no. */
export function roleProcedure(...roles: UserRole[]) {
  return protectedProcedure.use(({ ctx, next }) => {
    if (!roles.includes(ctx.user.role)) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'No autorizado.' });
    }
    return next();
  });
}

/** Exige permiso para una acción según la matriz RBAC central. FORBIDDEN (403) si no. */
export function actionProcedure(action: Action) {
  return protectedProcedure.use(({ ctx, next }) => {
    if (!can(ctx.user.role, action)) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'No tienes permiso para realizar esta acción.',
      });
    }
    return next();
  });
}
