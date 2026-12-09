import { QueryClient } from '@tanstack/react-query';

/**
 * QueryClient único de la app (singleton de módulo). Se usa en DOS lugares y debe
 * ser la MISMA instancia en ambos:
 *  - como contexto base del router (`createRouter({ context: { queryClient } })`),
 *    para que los `beforeLoad` lean el cache de `whoami` sin carreras;
 *  - en los providers de `app.tsx` (`trpc.Provider` y `QueryClientProvider`).
 *
 * Crearlo aquí (y no dentro de un componente) evita el patrón `queryClient: undefined!`
 * + inyección tardía vía la prop `context` de `RouterProvider`, que dejaba el
 * contexto del router sin `queryClient` durante el primer `beforeLoad`.
 */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
