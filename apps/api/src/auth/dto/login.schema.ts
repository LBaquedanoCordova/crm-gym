import { z } from 'zod';

export const loginSchema = z.object({
  tenantSlug: z.string().min(1, 'El gimnasio es requerido.'),
  email: z.string().email('Correo inválido.'),
  password: z.string().min(1, 'La contraseña es requerida.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
