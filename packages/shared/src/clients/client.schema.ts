import { z } from 'zod';
import { DOCUMENT_TYPES } from '../domain/document-types.js';
import { optionalText } from '../internal/zod.js';

/**
 * Contratos de entrada del módulo Clients. Fuente única compartida por la
 * validación del backend (procedimientos tRPC) y los formularios del frontend
 * (React Hook Form), para que no puedan desincronizarse.
 *
 * El documento (tipo + número) es INMUTABLE: solo se define al crear el cliente
 * (de él dependen cobros, renovaciones y acceso). La edición no lo incluye.
 */

const firstName = z.string().trim().min(1, 'El nombre es requerido.').max(80);
const lastName = z.string().trim().min(1, 'El apellido es requerido.').max(80);
const documentType = z.enum(DOCUMENT_TYPES, { message: 'Tipo de documento inválido.' });
const documentNumber = z
  .string()
  .trim()
  .min(4, 'El documento es demasiado corto.')
  .max(20, 'El documento es demasiado largo.');

/**
 * Último instante válido para la fecha de nacimiento: medianoche UTC del día
 * calendario actual en Lima. Las fechas del input llegan como medianoche UTC
 * del día elegido, así que comparar contra este valor permite "hoy" y rechaza
 * "mañana" sin desfase por la hora del día (evita el bug de comparar contra un
 * instante UTC, que en la tarde/noche de Lima dejaba pasar el día siguiente).
 */
function todayInLimaAsUtc(): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  return new Date(`${ymd}T00:00:00Z`);
}

const birthDate = optionalText(
  z.coerce
    .date()
    .min(new Date('1900-01-01'), 'Fecha de nacimiento inválida.')
    .refine((value) => value.getTime() <= todayInLimaAsUtc().getTime(), {
      message: 'La fecha de nacimiento no puede ser futura.',
    }),
);

/** Campos editables del cliente (sin documento, que es inmutable). */
const editableClient = z.object({
  firstName,
  lastName,
  phone: optionalText(z.string().trim().min(6, 'Teléfono inválido.').max(20)),
  email: optionalText(z.string().trim().email('Correo inválido.').max(120)),
  birthDate,
});

const baseClient = editableClient.extend({ documentType, documentNumber });

/**
 * Validación del número de documento por tipo (Perú):
 * - DNI: exactamente 8 dígitos.
 * - CE (Carné de Extranjería): alfanumérico, hasta 12 caracteres (no hay un
 *   formato oficial único; se valida de forma laxa para no rechazar válidos).
 * - Pasaporte: alfanumérico, 6 a 12 caracteres (varía por país emisor).
 */
function enforceDocument(
  data: { documentType: string; documentNumber: string },
  ctx: z.RefinementCtx,
): void {
  const value = data.documentNumber;
  if (data.documentType === 'DNI' && !/^\d{8}$/.test(value)) {
    ctx.addIssue({
      code: 'custom',
      path: ['documentNumber'],
      message: 'El DNI debe tener 8 dígitos.',
    });
  }
  if (data.documentType === 'CE' && !/^[A-Za-z0-9]{1,12}$/.test(value)) {
    ctx.addIssue({
      code: 'custom',
      path: ['documentNumber'],
      message: 'El carné de extranjería debe ser alfanumérico (hasta 12 caracteres).',
    });
  }
  if (data.documentType === 'PASSPORT' && !/^[A-Za-z0-9]{6,12}$/.test(value)) {
    ctx.addIssue({
      code: 'custom',
      path: ['documentNumber'],
      message: 'El pasaporte debe ser alfanumérico (6 a 12 caracteres).',
    });
  }
}

export const createClientSchema = baseClient.superRefine(enforceDocument);
export type CreateClientInput = z.infer<typeof createClientSchema>;

// La edición NO incluye tipo/número de documento (inmutable tras la creación).
export const updateClientSchema = editableClient.extend({
  id: z.string().uuid(),
  isActive: z.boolean().optional(),
});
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

/** Resolución del cliente por su código corto por negocio (p. ej. C-0001), para la URL. */
export const clientCodeSchema = z.object({ code: z.string().trim().min(1).max(20) });
export type ClientCodeInput = z.infer<typeof clientCodeSchema>;
