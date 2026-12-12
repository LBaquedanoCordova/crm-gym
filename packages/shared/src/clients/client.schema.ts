import { z } from 'zod';
import { DOCUMENT_TYPES } from '../domain/document-types.js';
import { optionalText } from '../internal/zod.js';

/**
 * Contratos de entrada del módulo Clients. Fuente única compartida por la
 * validación del backend (procedimientos tRPC) y los formularios del frontend
 * (React Hook Form), para que no puedan desincronizarse.
 */

const firstName = z.string().trim().min(1, 'El nombre es requerido.').max(80);
const lastName = z.string().trim().min(1, 'El apellido es requerido.').max(80);
const documentType = z.enum(DOCUMENT_TYPES, { message: 'Tipo de documento inválido.' });
const documentNumber = z
  .string()
  .trim()
  .min(6, 'El documento debe tener al menos 6 caracteres.')
  .max(20, 'El documento es demasiado largo.');

const birthDate = optionalText(
  z.coerce
    .date()
    .min(new Date('1900-01-01'), 'Fecha de nacimiento inválida.')
    .refine((value) => value.getTime() <= Date.now(), {
      message: 'La fecha de nacimiento no puede ser futura.',
    }),
);

const baseClient = z.object({
  firstName,
  lastName,
  documentType,
  documentNumber,
  phone: optionalText(z.string().trim().min(6, 'Teléfono inválido.').max(20)),
  email: optionalText(z.string().trim().email('Correo inválido.').max(120)),
  birthDate,
});

/** Para `DNI` se exige exactamente 8 dígitos (regla peruana). */
function enforceDni(
  data: { documentType: string; documentNumber: string },
  ctx: z.RefinementCtx,
): void {
  if (data.documentType === 'DNI' && !/^\d{8}$/.test(data.documentNumber)) {
    ctx.addIssue({
      code: 'custom',
      path: ['documentNumber'],
      message: 'El DNI debe tener 8 dígitos.',
    });
  }
}

export const createClientSchema = baseClient.superRefine(enforceDni);
export type CreateClientInput = z.infer<typeof createClientSchema>;

export const updateClientSchema = baseClient
  .extend({ id: z.string().uuid(), isActive: z.boolean().optional() })
  .superRefine(enforceDni);
export type UpdateClientInput = z.infer<typeof updateClientSchema>;

/** Búsqueda paginada por nombre o documento. */
export const clientSearchSchema = z.object({
  query: z.string().trim().max(80).optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
  /** Incluir clientes desactivados (soft-deleted). Por defecto se ocultan. */
  includeInactive: z.boolean().default(false),
});
export type ClientSearchInput = z.infer<typeof clientSearchSchema>;

export const clientIdSchema = z.object({ id: z.string().uuid() });
export type ClientIdInput = z.infer<typeof clientIdSchema>;
