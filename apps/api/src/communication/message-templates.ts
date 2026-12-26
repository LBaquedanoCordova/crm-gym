import type { MessageType } from '@crm-gym/shared';

/**
 * Lógica pura (sin BD ni I/O) de los mensajes de WhatsApp: formateo del número a
 * E.164 Perú para `wa.me` y render del texto por tipo de mensaje. Desarrollada con
 * tests (ver message-templates.spec.ts). El texto renderizado se usa tanto para el
 * modo log/`wa.me` como de respaldo legible; el envío por la API oficial usa
 * plantillas aprobadas por Meta (parámetros en el mismo payload) — Fase 5.
 */

/** Prefijo telefónico de Perú (sin '+', como lo requiere wa.me). */
const PERU_COUNTRY_CODE = '51';

/**
 * Normaliza un teléfono peruano a dígitos con código de país para `wa.me`
 * (p. ej. "987 654 321" → "51987654321"). Devuelve `null` si no hay suficientes
 * dígitos para un número válido (el llamador marca el mensaje como SKIPPED).
 * - 9 dígitos (celular local) → se antepone 51.
 * - 11 dígitos que ya empiezan con 51 → se dejan igual.
 * - Otros largos se devuelven tal cual (ya traen código de país).
 */
export function toWaMePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (digits.length === 9) return `${PERU_COUNTRY_CODE}${digits}`;
  return digits;
}

/** Construye un enlace `wa.me` con el mensaje prellenado (encodeado). */
export function buildWaMeUrl(phone: string | null | undefined, text: string): string | null {
  const normalized = toWaMePhone(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export interface WelcomeParams {
  clientName: string;
  gymName: string;
}
export interface PaymentConfirmationParams {
  clientName: string;
  planName: string;
  amount: number;
  /** Vencimiento resultante (YYYY-MM-DD). */
  endDate: string;
  receiptNumber: number;
}
export interface ReminderParams {
  clientName: string;
  planName: string;
  /** Vencimiento (YYYY-MM-DD). */
  endDate: string;
  /** Días que faltan para el vencimiento (>= 0). */
  daysLeft: number;
}

export type MessageParams = WelcomeParams | PaymentConfirmationParams | ReminderParams;

/** Monto en soles con 2 decimales (p. ej. 100 → "S/ 100.00"). */
function soles(amount: number): string {
  return `S/ ${amount.toFixed(2)}`;
}

/** Días restantes en lenguaje natural ("hoy", "mañana", "en N días"). */
function daysLeftPhrase(daysLeft: number): string {
  if (daysLeft <= 0) return 'hoy';
  if (daysLeft === 1) return 'mañana';
  return `en ${daysLeft} días`;
}

/** Texto en español del mensaje de bienvenida. */
export function renderWelcome({ clientName, gymName }: WelcomeParams): string {
  return `¡Hola ${clientName}! Te damos la bienvenida a ${gymName}. Tu registro fue exitoso. ¡Nos vemos en el gym! 💪`;
}

/** Texto en español de la confirmación de pago. */
export function renderPaymentConfirmation({
  clientName,
  planName,
  amount,
  endDate,
  receiptNumber,
}: PaymentConfirmationParams): string {
  return `Hola ${clientName}, confirmamos tu pago de ${soles(amount)} por el plan ${planName}. Tu membresía está vigente hasta el ${endDate}. Recibo N° ${receiptNumber}. ¡Gracias!`;
}

/** Texto en español del recordatorio de vencimiento. */
export function renderReminder({
  clientName,
  planName,
  endDate,
  daysLeft,
}: ReminderParams): string {
  return `Hola ${clientName}, te recordamos que tu membresía (${planName}) vence ${daysLeftPhrase(
    daysLeft,
  )}, el ${endDate}. Acércate a recepción para renovarla y no perder tu rutina. 💪`;
}

export interface ManualContactParams {
  clientName: string;
  planName: string;
  /** Vencimiento (YYYY-MM-DD). */
  endDate: string;
}

/** Texto `wa.me` para un cliente por vencer (seguimiento manual, canal WA_ME). */
export function renderManualExpiring({
  clientName,
  planName,
  endDate,
}: ManualContactParams): string {
  return `Hola ${clientName}, tu membresía (${planName}) está por vencer el ${endDate}. Acércate a recepción para renovarla. 💪`;
}

/** Texto `wa.me` para un cliente moroso (membresía vencida, seguimiento manual). */
export function renderManualOverdue({
  clientName,
  planName,
  endDate,
}: ManualContactParams): string {
  return `Hola ${clientName}, tu membresía (${planName}) venció el ${endDate}. ¡Te esperamos para que retomes tu rutina! Renueva en recepción. 💪`;
}

/** Texto `wa.me` para un cliente en riesgo de abandono (sin asistir hace tiempo). */
export function renderManualAtRisk({ clientName }: { clientName: string }): string {
  return `Hola ${clientName}, te extrañamos en el gym. ¿Todo bien? Cuéntanos cómo podemos ayudarte a retomar tu rutina. 💪`;
}

/** Render del texto según el tipo de mensaje y sus parámetros. */
export function renderMessage(type: MessageType, params: MessageParams): string {
  switch (type) {
    case 'WELCOME':
      return renderWelcome(params as WelcomeParams);
    case 'PAYMENT_CONFIRMATION':
      return renderPaymentConfirmation(params as PaymentConfirmationParams);
    case 'EXPIRATION_REMINDER':
      return renderReminder(params as ReminderParams);
  }
}
