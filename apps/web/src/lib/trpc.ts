import { createTRPCReact } from '@trpc/react-query';
import type { AppRouter } from '@crm-gym/api';

/**
 * Hooks tRPC tipados end-to-end a partir del tipo AppRouter del backend.
 * Solo se importa el TIPO (import type): no se empaqueta código del servidor.
 */
export const trpc = createTRPCReact<AppRouter>();
