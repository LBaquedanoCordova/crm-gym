import { z } from 'zod';

/**
 * Contrato de entrada del login. Fuente única de verdad compartida por la
 * validación del backend (procedimiento tRPC) y el formulario del frontend
 * (React Hook Form), para que no puedan desincronizarse.
 */
export const loginSchema = z.object({
  tenantSlug: z.string().min(1, 'El gimnasio es requerido.'),
  email: z.string().email('Correo inválido.'),
  password: z.string().min(1, 'La contraseña es requerida.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
