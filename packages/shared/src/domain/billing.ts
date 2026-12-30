/**
 * Constantes del dominio de facturación electrónica (Fase 4, módulo opcional). La
 * boleta electrónica SUNAT se emite en caja al momento del pago (si el negocio la
 * activa); si no, se mantiene el recibo interno no tributario. En sincronía con el
 * enum `InvoiceStatus` de Prisma.
 */

export const INVOICE_STATUSES = ['PENDING', 'ISSUED', 'FAILED', 'VOIDED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  PENDING: 'Pendiente',
  ISSUED: 'Emitida',
  FAILED: 'Fallida',
  VOIDED: 'Anulada',
};

/** IGV peruano (18%). La boleta desglosa base gravada + IGV = total. */
export const IGV_RATE = 0.18;
