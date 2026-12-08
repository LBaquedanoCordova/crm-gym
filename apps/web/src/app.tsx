import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import superjson from 'superjson';
import type { AppRouter } from '@crm-gym/api';
import { trpc } from '@/lib/trpc';
import { createRefreshLink } from '@/lib/refresh-link';
import { router } from '@/router';
import { useAuthState, whoamiQueryKey } from '@/features/auth/use-auth';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/trpc';

// credentials: 'include' → envía/recibe la cookie httpOnly de sesión (CORS con credenciales).
const fetchWithCredentials: typeof fetch = (url, options) =>
  fetch(url, { ...options, credentials: 'include' });

/**
 * Bloquea el render del router hasta que la primera consulta `whoami` resuelve
 * (así los guards ya leen un cache poblado) y le inyecta el `queryClient` como
 * contexto: los `beforeLoad` derivan la sesión del cache, sin carreras.
 */
function InnerApp({ queryClient }: { queryClient: QueryClient }) {
  const auth = useAuthState();

  if (auth.status === 'pending') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center text-sm text-[var(--color-muted-foreground)]"
      >
        Cargando…
      </div>
    );
  }

  return <RouterProvider router={router} context={{ queryClient }} />;
}

export function App() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [trpcClient] = useState(() => {
    // Cliente aparte (solo HTTP) para llamar auth.refresh sin reentrar en el link
    // de refresh (evita recursión) y sin depender del cliente aún en construcción.
    const refreshClient = createTRPCClient<AppRouter>({
      links: [httpBatchLink({ url: API_URL, transformer: superjson, fetch: fetchWithCredentials })],
    });

    return trpc.createClient({
      links: [
        createRefreshLink({
          refresh: () => refreshClient.auth.refresh.mutate().then(() => undefined),
          onRefreshFailed: () => {
            // La sesión expiró de verdad: márcala como no autenticada (sin refetch
            // en bucle) y envía a /login; los guards del router confirman el redirect.
            queryClient.setQueryData(whoamiQueryKey(), null);
            void router.navigate({ to: '/login' });
          },
        }),
        httpBatchLink({ url: API_URL, transformer: superjson, fetch: fetchWithCredentials }),
      ],
    });
  });

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <InnerApp queryClient={queryClient} />
      </QueryClientProvider>
    </trpc.Provider>
  );
}
