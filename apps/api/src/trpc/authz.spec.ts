import { TRPCError } from '@trpc/server';
import { UserRole } from '../prisma/client.js';
import { actionProcedure, protectedProcedure, router } from './trpc.js';
import type { AuthenticatedUser, TrpcContext } from './context.js';

const testRouter = router({
  secret: protectedProcedure.query(() => 'ok'),
  listUsers: actionProcedure('user:read').query(() => 'ok'),
});

function makeContext(user: AuthenticatedUser | null): TrpcContext {
  return { user, req: {} as never, res: {} as never };
}

async function errorCodeOf(fn: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return error instanceof TRPCError ? error.code : 'OTHER';
  }
}

describe('Autorización en procedimientos tRPC', () => {
  it('sin sesión → UNAUTHORIZED (401)', async () => {
    const caller = testRouter.createCaller(makeContext(null));
    expect(await errorCodeOf(() => caller.secret())).toBe('UNAUTHORIZED');
  });

  it('recepción sin permiso user:read → FORBIDDEN (403)', async () => {
    const caller = testRouter.createCaller(
      makeContext({ id: 'u', tenantId: 't', role: UserRole.RECEPTIONIST }),
    );
    expect(await errorCodeOf(() => caller.listUsers())).toBe('FORBIDDEN');
  });

  it('owner con permiso → ejecuta', async () => {
    const caller = testRouter.createCaller(
      makeContext({ id: 'u', tenantId: 't', role: UserRole.OWNER }),
    );
    expect(await caller.listUsers()).toBe('ok');
  });

  it('usuario autenticado accede a un procedimiento protegido', async () => {
    const caller = testRouter.createCaller(
      makeContext({ id: 'u', tenantId: 't', role: UserRole.ADMIN }),
    );
    expect(await caller.secret()).toBe('ok');
  });
});
