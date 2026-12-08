import { createExpressMiddleware } from '@trpc/server/adapters/express';
import type { Request, RequestHandler } from 'express';
import { runWithContext } from '../prisma/tenant-context.js';
import type { CookieService } from '../auth/cookie.service.js';
import type { TokenService } from '../auth/token.service.js';
import type { AppRouter } from './trpc.router.js';
import type { AuthenticatedUser, TrpcContext } from './context.js';

type RequestWithAuth = Request & { auth?: AuthenticatedUser | null };

/**
 * Monta tRPC sobre Express. Por cada request: verifica el access token de la
 * cookie, construye el usuario del contexto y activa el ALS de tenant para que
 * la extensión RLS de Prisma filtre por tenant durante toda la operación.
 */
export function createTrpcMiddleware(params: {
  appRouter: AppRouter;
  tokenService: TokenService;
  cookieService: CookieService;
}): RequestHandler {
  const { appRouter, tokenService, cookieService } = params;

  const handler = createExpressMiddleware({
    router: appRouter,
    createContext: ({ req, res }): TrpcContext => ({
      user: (req as RequestWithAuth).auth ?? null,
      req,
      res,
    }),
  });

  return (req, res, next) => {
    void (async () => {
      let user: AuthenticatedUser | null = null;
      const token = cookieService.readAccessToken(req);
      if (token) {
        try {
          const payload = await tokenService.verifyAccess(token);
          user = { id: payload.sub, tenantId: payload.tenantId, role: payload.role };
        } catch {
          user = null;
        }
      }
      (req as RequestWithAuth).auth = user;
      runWithContext({ tenantId: user?.tenantId, userId: user?.id }, () =>
        handler(req, res, next),
      );
    })();
  };
}
