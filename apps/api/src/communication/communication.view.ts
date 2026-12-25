import type {
  MessageChannel,
  MessageStatus,
  MessageType,
  MembershipDerivedState,
} from '@crm-gym/shared';
import type { CommunicationMessage, TenantSettings } from '../prisma/client.js';

/** Vista de un mensaje (bitácora). Sin credenciales ni payload interno. */
export interface MessageView {
  id: string;
  type: MessageType;
  channel: MessageChannel;
  status: MessageStatus;
  clientName: string | null;
  toPhone: string | null;
  error: string | null;
  createdAt: Date;
  sentAt: Date | null;
}

type MessageWithClient = CommunicationMessage & {
  client: { firstName: string; lastName: string } | null;
};

export function toMessageView(message: MessageWithClient): MessageView {
  return {
    id: message.id,
    type: message.type,
    channel: message.channel,
    status: message.status,
    clientName: message.client ? `${message.client.firstName} ${message.client.lastName}` : null,
    toPhone: message.toPhone,
    error: message.error,
    createdAt: message.createdAt,
    sentAt: message.sentAt,
  };
}

/** Resumen de seguimiento de envíos automáticos (producto §5). */
export interface MessageTrackingSummary {
  from: Date;
  to: Date;
  total: number;
  /** Conteo por tipo y estado (p. ej. byTypeStatus.WELCOME.SENT = 12). */
  byTypeStatus: Record<MessageType, Record<MessageStatus, number>>;
  recent: MessageView[];
}

/** Un contacto de la lista de seguimiento, con enlace wa.me listo para enviar. */
export interface ContactItem {
  clientId: string;
  clientCode: string;
  clientName: string;
  phone: string | null;
  /** Enlace wa.me con el mensaje prellenado, o null si el cliente no tiene teléfono. */
  waMeUrl: string | null;
  planName: string;
  endDate: string;
  state: MembershipDerivedState;
  daysSinceLastAttendance: number | null;
}

export interface ContactList {
  upcoming: ContactItem[];
  overdue: ContactItem[];
  atRisk: ContactItem[];
}

/** Settings de mensajería expuestos al frontend. NUNCA incluye el access_token. */
export interface TenantSettingsView {
  whatsappEnabled: boolean;
  whatsappPhoneNumberId: string | null;
  /** `true` si hay un access_token guardado (sin exponer su valor). */
  whatsappConfigured: boolean;
  reminderEnabled: boolean;
  reminderOffsetsDays: number[];
  welcomeEnabled: boolean;
  paymentConfirmationEnabled: boolean;
}

export function toTenantSettingsView(settings: TenantSettings): TenantSettingsView {
  return {
    whatsappEnabled: settings.whatsappEnabled,
    whatsappPhoneNumberId: settings.whatsappPhoneNumberId,
    whatsappConfigured: Boolean(settings.whatsappAccessToken),
    reminderEnabled: settings.reminderEnabled,
    reminderOffsetsDays: settings.reminderOffsetsDays,
    welcomeEnabled: settings.welcomeEnabled,
    paymentConfirmationEnabled: settings.paymentConfirmationEnabled,
  };
}
