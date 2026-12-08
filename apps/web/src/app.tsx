import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { httpBatchLink } from '@trpc/client';
import superjson from 'superjson';
import { trpc } from '@/lib/trpc';
import { router } from '@/router';
import { useAuthState } from '@/features/auth/use-auth';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/trpc';

/**
 * Bloquea el render del router hasta que la primera consulta `whoami` resuelve
 * (así los guards ya leen un cache poblado) y le inyecta el `queryClient` como
 * contexto: los `beforeLoad` derivan la sesión del cache, sin carreras.
 */
function InnerApp({ queryClient }: { queryClient: QueryClient }) {
  const auth = useAuthState();

  if (auth.status === 'pending') {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[var(--color-muted-foreground)]">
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
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        httpBatchLink({
          url: API_URL,
          transformer: superjson,
          // credentials: 'include' → envía la cookie httpOnly de sesión (CORS con credenciales).
          fetch(url, options) {
            return fetch(url, { ...options, credentials: 'include' });
          },
        }),
      ],
    }),
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <InnerApp queryClient={queryClient} />
      </QueryClientProvider>
    </trpc.Provider>
  );
}
