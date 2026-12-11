/**
 * Tipos de documento de identidad válidos en Perú (definición de producto §10).
 * Debe mantenerse en sincronía con el enum `DocumentType` de Prisma
 * (apps/api/prisma/schema.prisma). El backend usa el enum como fuente de verdad;
 * el frontend consume estas constantes para selects y etiquetas, sin literales sueltos.
 */
export const DOCUMENT_TYPES = ['DNI', 'CE', 'PASSPORT'] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Etiquetas en español (Perú) para mostrar el tipo de documento en la UI. */
export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  DNI: 'DNI',
  CE: 'Carné de extranjería',
  PASSPORT: 'Pasaporte',
};

export function isDocumentType(value: string): value is DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function documentTypeLabel(value: string): string {
  return isDocumentType(value) ? DOCUMENT_TYPE_LABELS[value] : value;
}
