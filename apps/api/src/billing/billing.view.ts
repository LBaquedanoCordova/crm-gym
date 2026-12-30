import type { InvoiceStatus } from '@crm-gym/shared';
import { formatInvoiceNumber } from './boleta-format.js';
import type { Invoice, TenantSettings } from '../prisma/client.js';

/**
 * Config de facturación expuesta a la UI. El token del OSE NUNCA se devuelve; solo
 * se indica si hay credenciales guardadas (`oseConfigured`), igual que WhatsApp.
 */
export interface BillingConfigView {
  billingEnabled: boolean;
  ruc: string | null;
  legalName: string | null;
  series: string;
  oseBaseUrl: string | null;
  oseConfigured: boolean;
}

export function toBillingConfigView(row: TenantSettings | null): BillingConfigView {
  return {
    billingEnabled: row?.billingEnabled ?? false,
    ruc: row?.billingRuc ?? null,
    legalName: row?.billingLegalName ?? null,
    series: row?.billingSeries ?? 'B001',
    oseBaseUrl: row?.billingOseBaseUrl ?? null,
    oseConfigured: Boolean(row?.billingOseToken),
  };
}

export interface InvoiceView {
  id: string;
  status: InvoiceStatus;
  series: string | null;
  number: number | null;
  /** SERIE-NÚMERO legible (null si aún no se emitió). */
  fullNumber: string | null;
  total: number;
  clientName: string | null;
  clientDocument: string | null;
  providerInvoiceId: string | null;
  error: string | null;
  issuedAt: Date | null;
  createdAt: Date;
}

export function toInvoiceView(invoice: Invoice): InvoiceView {
  return {
    id: invoice.id,
    status: invoice.status,
    series: invoice.series,
    number: invoice.number,
    fullNumber:
      invoice.series && invoice.number != null
        ? formatInvoiceNumber(invoice.series, invoice.number)
        : null,
    total: Number(invoice.total),
    clientName: invoice.clientName,
    clientDocument: invoice.clientDocument,
    providerInvoiceId: invoice.providerInvoiceId,
    error: invoice.error,
    issuedAt: invoice.issuedAt,
    createdAt: invoice.createdAt,
  };
}
