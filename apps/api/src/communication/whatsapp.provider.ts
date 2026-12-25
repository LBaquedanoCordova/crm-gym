import { Injectable, Logger } from '@nestjs/common';

/**
 * Abstracción del envío por WhatsApp. Dos implementaciones:
 *  - `MetaWhatsAppProvider`: llamada real a la Graph API de Meta (Fase 5, cuando el
 *    negocio tiene credenciales y plantillas aprobadas).
 *  - `LogWhatsAppProvider`: no-op que registra el mensaje (desarrollo, tests y
 *    negocios sin WhatsApp habilitado). Permite correr toda la Fase 3 en local sin
 *    credenciales reales.
 * `CommunicationService` elige la implementación según `TenantSettings`.
 */
export interface WhatsAppSendInput {
  /** Base de la Graph API (p. ej. https://graph.facebook.com/v21.0). */
  baseUrl: string;
  phoneNumberId: string;
  accessToken: string;
  /** Teléfono destino en dígitos con código de país (E.164 sin '+'). */
  toPhone: string;
  /** Nombre de la plantilla aprobada por Meta (si aplica). */
  templateName: string | null;
  /** Texto legible del mensaje (modo log y respaldo). */
  text: string;
}

export interface WhatsAppSendResult {
  providerMessageId?: string;
}

export interface WhatsAppProvider {
  send(input: WhatsAppSendInput): Promise<WhatsAppSendResult>;
}

/**
 * Implementación real contra la Cloud API de Meta. Envía un mensaje de plantilla
 * (business-initiated). El contrato HTTP exacto y las plantillas aprobadas se
 * finalizan en Fase 5; en Fase 3 este provider no se ejercita en local (los
 * negocios corren con WhatsApp deshabilitado → LogWhatsAppProvider).
 */
@Injectable()
export class MetaWhatsAppProvider implements WhatsAppProvider {
  async send(input: WhatsAppSendInput): Promise<WhatsAppSendResult> {
    const url = `${input.baseUrl}/${input.phoneNumberId}/messages`;
    const body = input.templateName
      ? {
          messaging_product: 'whatsapp',
          to: input.toPhone,
          type: 'template',
          template: {
            name: input.templateName,
            language: { code: 'es' },
            components: [{ type: 'body', parameters: [{ type: 'text', text: input.text }] }],
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: input.toPhone,
          type: 'text',
          text: { body: input.text },
        };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`WhatsApp API respondió ${response.status}: ${detail.slice(0, 300)}`);
    }

    const json = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
    } | null;
    return { providerMessageId: json?.messages?.[0]?.id };
  }
}

/**
 * Implementación de log: no llama a ninguna API, solo registra el envío. Se usa en
 * desarrollo, tests y para negocios sin WhatsApp habilitado. Nunca falla.
 */
@Injectable()
export class LogWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger('WhatsApp(log)');

  send(input: WhatsAppSendInput): Promise<WhatsAppSendResult> {
    this.logger.log(`→ ${input.toPhone}: ${input.text}`);
    return Promise.resolve({ providerMessageId: `log:${Date.now()}` });
  }
}
