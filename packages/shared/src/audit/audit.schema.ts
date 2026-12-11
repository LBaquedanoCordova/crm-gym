import { z } from 'zod';
import { optionalText } from '../internal/zod.js';

/** Filtro de la consulta del registro de auditoría (owner/admin). */
export const auditSearchSchema = z.object({
  action: optionalText(z.string().trim().max(80)),
  from: optionalText(z.coerce.date()),
  to: optionalText(z.coerce.date()),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
});
export type AuditSearchInput = z.infer<typeof auditSearchSchema>;
