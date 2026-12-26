/** Nombres de las colas/schedules de pg-boss (Fase 3). Fuente única de verdad. */
export const QUEUE_WHATSAPP_SEND = 'whatsapp-send';
export const QUEUE_WHATSAPP_SWEEP = 'whatsapp-outbox-sweep';
export const QUEUE_MEMBERSHIP_EXPIRATION = 'membership-expiration';
export const QUEUE_EXPIRATION_REMINDERS = 'expiration-reminders';

/** Colas de facturación electrónica (Fase 4, patrón outbox). */
export const QUEUE_INVOICE_ISSUE = 'invoice-issue';
export const QUEUE_INVOICE_SWEEP = 'invoice-outbox-sweep';

/** Payload del job de envío por WhatsApp (outbox). */
export interface WhatsAppSendJob {
  tenantId: string;
  messageId: string;
}

/** Payload del job de emisión de boleta (outbox de facturación). */
export interface InvoiceIssueJob {
  tenantId: string;
  invoiceId: string;
}
