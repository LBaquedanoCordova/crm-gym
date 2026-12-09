import { createExpressMiddleware } from '@trpc/server/adapters/express';
import type { Request, RequestHandler } from 'express';
import { runWithContext } from '../prisma/tenant-context.js';
import type { CookieService } from '../auth/cookie.service.js';
import type { TokenService } from '../auth/token.service.js';
import type { AppRouter } from './trpc.router.js';
import type { RateLimitService, RateLimitOptions } from './rate-limit.service.js';
import type { AuthenticatedUser, TrpcContext } from './context.js';

type RequestWithAuth = Request & { auth?: AuthenticatedUser | null };

/**
 * Límite baseline por IP para TODO /trpc (cada request HTTP, incluidas las
 * batched). Es una red de protección anti-abuso que cubre logout y cualquier
 * procedimiento; los límites estrictos y amigables siguen en login/refresh.
 * Store en memoria (por instancia) — distribuido en Fase 5.
 */
const GLOBAL_TRPC_RATE_LIMIT: RateLimitOptions = { windowMs: 60_000, max: 300 };

/**
 * Monta tRPC sobre Express. Por cada request: aplica el límite baseline por IP,
 * verifica el access token de la cookie, construye el usuario del contexto y
 * activa el ALS de tenant para que la extensión RLS de Prisma filtre por tenant
 * durante toda la operación.
 */
export function createTrpcMiddleware(params: {
  appRouter: AppRouter;
  tokenService: TokenService;
  cookieService: CookieService;
  rateLimiter: RateLimitService;
}): RequestHandler {
  const { appRouter, tokenService, cookieService, rateLimiter } = params;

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
      // Límite baseline por IP antes de cualquier trabajo. `hit` lanza al exceder;
      // al ser middleware Express crudo, respondemos 429 directamente (no pasa por
      // el errorFormatter de tRPC).
      try {
        rateLimiter.hit(`trpc:${req.ip ?? 'unknown'}`, GLOBAL_TRPC_RATE_LIMIT);
      } catch {
        res
          .status(429)
          .json({ error: { message: 'Demasiadas solicitudes. Reintenta en unos momentos.' } });
        return;
      }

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
      runWithContext({ tenantId: user?.tenantId, userId: user?.id }, () => handler(req, res, next));
    })();
  };
}
