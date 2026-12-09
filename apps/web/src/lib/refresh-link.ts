import { TRPCClientError, type TRPCLink } from '@trpc/client';
import { observable } from '@trpc/server/observable';
import type { AppRouter } from '@crm-gym/api';

/**
 * Link tRPC que recupera la sesión de forma transparente: cuando una operación
 * (que no sea del router `auth`) falla con UNAUTHORIZED —típicamente porque el
 * access token de ~15 min expiró—, llama UNA vez a `auth.refresh` (rotación de
 * cookies httpOnly en el backend) y reintenta la operación original.
 *
 * - Deduplicado: varias operaciones que fallan a la vez comparten un solo
 *   refresh en vuelo.
 * - Si el refresh falla (p. ej. el refresh token también expiró), se invoca
 *   `onRefreshFailed` (cerrar sesión en el cliente) y se propaga el error.
 */
export function createRefreshLink(opts: {
  refresh: () => Promise<void>;
  onRefreshFailed: () => void;
}): TRPCLink<AppRouter> {
  let inFlight: Promise<void> | null = null;

  const runRefresh = (): Promise<void> => {
    if (!inFlight) {
      inFlight = opts.refresh().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };

  return () =>
    ({ op, next }) =>
      observable((observer) => {
        const isAuthOp = op.path.startsWith('auth.');
        let retried = false;
        let subscription: { unsubscribe: () => void } | undefined;

        const execute = () => {
          subscription = next(op).subscribe({
            next: (value) => observer.next(value),
            error: (err) => {
              const code =
                err instanceof TRPCClientError
                  ? (err.data as { code?: string } | null)?.code
                  : undefined;

              if (code === 'UNAUTHORIZED' && !isAuthOp && !retried) {
                retried = true;
                runRefresh().then(
                  () => execute(),
                  () => {
                    opts.onRefreshFailed();
                    observer.error(err);
                  },
                );
                return;
              }
              observer.error(err);
            },
            complete: () => observer.complete(),
          });
        };

        execute();
        return () => subscription?.unsubscribe();
      });
}
