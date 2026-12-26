/** Nombres de las colas/schedules de pg-boss (Fase 3). Fuente única de verdad. */
export const QUEUE_WHATSAPP_SEND = 'whatsapp-send';
export const QUEUE_WHATSAPP_SWEEP = 'whatsapp-outbox-sweep';
export const QUEUE_MEMBERSHIP_EXPIRATION = 'membership-expiration';
export const QUEUE_EXPIRATION_REMINDERS = 'expiration-reminders';

/** Payload del job de envío por WhatsApp (outbox). */
export interface WhatsAppSendJob {
  tenantId: string;
  messageId: string;
}
