import { Injectable, Logger } from '@nestjs/common';
import type { BoletaPayload } from './boleta-format.js';

/**
 * Abstracción de la emisión de boletas ante el OSE (operador de servicios
 * electrónicos), con dos implementaciones inyectadas por DI (mismo patrón que
 * `WhatsAppProvider`):
 *  - `OseInvoiceProvider`: llamada real a la API REST del OSE (Fase 5, cuando el
 *    negocio tiene credenciales de producción).
 *  - `LogInvoiceProvider`: mock local que simula la aceptación (genera un CDR
 *    ficticio) sin red. Permite correr toda la Fase 4 en local sin OSE real.
 * `BillingService` elige la implementación según la config del tenant.
 */
export interface EmitInvoiceInput {
  baseUrl: string;
  accessToken: string;
  /** Clave de idempotencia (derivada del paymentId): evita doble emisión ante retry. */
  idempotencyKey: string;
  boleta: BoletaPayload;
  /** Timeout en ms para la llamada al OSE (corta un OSE colgado). */
  timeoutMs: number;
}

export interface EmitInvoiceResult {
  /** Id de la boleta en el OSE (para consultas/anulación). */
  providerInvoiceId: string;
  /** Constancia de recepción (CDR) devuelta por SUNAT vía el OSE. */
  cdr: unknown;
}

export interface InvoiceProvider {
  emitBoleta(input: EmitInvoiceInput): Promise<EmitInvoiceResult>;
}

/**
 * Implementación real contra la API REST del OSE. El contrato HTTP exacto lo define
 * el proveedor y se finaliza en Fase 5; en Fase 4 este provider no se ejercita en
 * local (los negocios corren con el OSE sin credenciales → LogInvoiceProvider).
 * Usa `AbortController` para cortar un OSE colgado (resiliencia).
 */
@Injectable()
export class OseInvoiceProvider implements InvoiceProvider {
  async emitBoleta(input: EmitInvoiceInput): Promise<EmitInvoiceResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    try {
      const response = await fetch(`${input.baseUrl}/invoices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          'Content-Type': 'application/json',
          // Idempotencia a nivel OSE: un reintento con la misma clave no duplica.
          'Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify(input.boleta),
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`OSE respondió ${response.status}: ${detail.slice(0, 300)}`);
      }
      const json = (await response.json().catch(() => null)) as {
        id?: string;
        cdr?: unknown;
      } | null;
      return {
        providerInvoiceId: json?.id ?? input.idempotencyKey,
        cdr: json?.cdr ?? null,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Mock de log: no llama a ningún OSE, simula la aceptación inmediata. Se usa en
 * desarrollo, tests y negocios sin credenciales de OSE. Nunca falla.
 */
@Injectable()
export class LogInvoiceProvider implements InvoiceProvider {
  private readonly logger = new Logger('Invoice(log)');

  emitBoleta(input: EmitInvoiceInput): Promise<EmitInvoiceResult> {
    const ref = `${input.boleta.series}-${input.boleta.number}`;
    this.logger.log(`Boleta ${ref} emitida (modo log) por S/ ${input.boleta.total}.`);
    return Promise.resolve({
      providerInvoiceId: `log:${input.idempotencyKey}`,
      cdr: { status: 'ACCEPTED', simulated: true, reference: ref },
    });
  }
}
