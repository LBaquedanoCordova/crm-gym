import { z } from 'zod';

/**
 * Campo de texto opcional de formulario: trata la cadena vacía (lo que envía un
 * input HTML sin llenar) como "ausente" (undefined), aplicando luego el schema
 * interno. Evita que validaciones como `.email()` fallen sobre "".
 */
export function optionalText<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional(),
  );
}
