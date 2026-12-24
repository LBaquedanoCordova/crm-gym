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

/**
 * Campo numérico de formulario: normaliza lo que envía un `<input type="number">`
 * antes de validar. Un input numérico vacío (con `valueAsNumber`) produce `NaN`,
 * y uno sin `valueAsNumber` produce `""`; ambos, junto con `null`, se tratan como
 * "ausente" (undefined). Así un número requerido muestra su mensaje en español
 * (p. ej. "El precio es requerido.") en vez del "expected number, received NaN"
 * por defecto, y un número opcional vacío queda en undefined sin romper la
 * validación. Pasa el schema ya `.optional()` para campos opcionales.
 */
export function numericField<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess((value) => {
    if (value === '' || value == null) return undefined;
    if (typeof value === 'number' && Number.isNaN(value)) return undefined;
    return value;
  }, schema);
}
