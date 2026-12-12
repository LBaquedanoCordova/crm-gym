import { z } from 'zod';
import { ROLES } from '../domain/roles.js';

/**
 * Contratos del módulo Users (gestión de empleados internos del gimnasio).
 * Roles fijos (definición de producto §6). La contraseña se valida aquí y el
 * backend la hashea con bcrypt (nunca viaja ni se almacena en claro).
 */
const email = z.string().trim().toLowerCase().email('Correo inválido.').max(120);
const firstName = z.string().trim().min(1, 'El nombre es requerido.').max(80);
const lastName = z.string().trim().min(1, 'El apellido es requerido.').max(80);
const role = z.enum(ROLES, { message: 'Rol inválido.' });
const password = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(72, 'La contraseña es demasiado larga.')
  .regex(/[a-z]/, 'Incluye al menos una letra minúscula.')
  .regex(/[A-Z]/, 'Incluye al menos una letra mayúscula.')
  .regex(/\d/, 'Incluye al menos un número.');

export const createUserSchema = z.object({
  email,
  firstName,
  lastName,
  role,
  password,
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  id: z.string().uuid(),
  firstName,
  lastName,
  role,
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const setUserActiveSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean(),
});
export type SetUserActiveInput = z.infer<typeof setUserActiveSchema>;

export const resetUserPasswordSchema = z.object({
  id: z.string().uuid(),
  password,
});
export type ResetUserPasswordInput = z.infer<typeof resetUserPasswordSchema>;

export const userIdSchema = z.object({ id: z.string().uuid() });
export type UserIdInput = z.infer<typeof userIdSchema>;
