import { Injectable, Logger } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import {
  DEFAULT_REMINDER_OFFSETS_DAYS,
  MESSAGE_STATUSES,
  MESSAGE_TYPES,
  type CommunicationTrackingInput,
  type MessageStatus,
  type MessageType,
  type UpdateTenantSettingsInput,
} from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { AccessService, type FollowUpItem } from '../access/access.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { SecretCipherService } from '../common/crypto/secret-cipher.service.js';
import { PgBossService } from '../jobs/pg-boss.service.js';
import { QUEUE_WHATSAPP_SEND } from '../jobs/queues.js';
import { addDays, diffDays } from '../memberships/membership-rules.js';
import { limaToday, toYmd } from '../common/utils/time.js';
import { Prisma, type TenantSettings } from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';
import { runWithTenant } from '../prisma/tenant-context.js';
import {
  renderManualAtRisk,
  renderManualExpiring,
  renderManualOverdue,
  renderPaymentConfirmation,
  renderReminder,
  renderWelcome,
  toWaMePhone,
  buildWaMeUrl,
} from './message-templates.js';
import { LogWhatsAppProvider, MetaWhatsAppProvider } from './whatsapp.provider.js';
import {
  toMessageView,
  toTenantSettingsView,
  type ContactItem,
  type ContactList,
  type MessageTrackingSummary,
  type TenantSettingsView,
} from './communication.view.js';

/** Flags efectivos de mensajería (settings del tenant, con los valores por defecto). */
interface EffectiveSettings {
  whatsappEnabled: boolean;
  whatsappPhoneNumberId: string | null;
  whatsappAccessToken: string | null;
  reminderEnabled: boolean;
  reminderOffsetsDays: number[];
  welcomeEnabled: boolean;
  paymentConfirmationEnabled: boolean;
}

const DEFAULT_SETTINGS: EffectiveSettings = {
  whatsappEnabled: false,
  whatsappPhoneNumberId: null,
  whatsappAccessToken: null,
  reminderEnabled: true,
  reminderOffsetsDays: [...DEFAULT_REMINDER_OFFSETS_DAYS],
  welcomeEnabled: true,
  paymentConfirmationEnabled: true,
};

function effectiveSettings(row: TenantSettings | null): EffectiveSettings {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    whatsappEnabled: row.whatsappEnabled,
    whatsappPhoneNumberId: row.whatsappPhoneNumberId,
    whatsappAccessToken: row.whatsappAccessToken,
    reminderEnabled: row.reminderEnabled,
    reminderOffsetsDays: row.reminderOffsetsDays,
    welcomeEnabled: row.welcomeEnabled,
    paymentConfirmationEnabled: row.paymentConfirmationEnabled,
  };
}

/** Datos del cobro necesarios para la confirmación de pago (sin acoplar al modelo). */
export interface PaymentConfirmationData {
  clientId: string;
  planName: string;
  amount: number;
  /** Vencimiento resultante de la membresía. */
  endDate: Date;
  receiptNumber: number;
}

/**
 * Comunicación (Fase 3): mensajería automática por WhatsApp (bienvenida,
 * confirmación de pago, recordatorio de vencimiento) con patrón OUTBOX, y
 * comunicación semiautomática por `wa.me` (lista de contacto de morosos / riesgo).
 *
 * Outbox: los disparadores (alta de cliente, cobro) insertan un
 * `CommunicationMessage` PENDING en la MISMA transacción del negocio; el envío real
 * es asíncrono (job `whatsapp-send` de pg-boss) y nunca bloquea ni tumba la
 * operación. El barredor reencola los PENDING cuya publicación falló tras el commit.
 *
 * Proveedor: `MetaWhatsAppProvider` (API oficial) si el negocio tiene WhatsApp
 * habilitado y credenciales; si no, `LogWhatsAppProvider` (modo log, dev/sin
 * credenciales). Toda la fase corre en local sin credenciales reales.
 */
@Injectable()
export class CommunicationService {
  private readonly logger = new Logger(CommunicationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly config: AppConfigService,
    private readonly pgBoss: PgBossService,
    private readonly meta: MetaWhatsAppProvider,
    private readonly log: LogWhatsAppProvider,
    private readonly cipher: SecretCipherService,
  ) {}

  // --- Encolado (outbox, dentro de la transacción del negocio) ---------------

  /**
   * Encola el mensaje de bienvenida al dar de alta un cliente. Se llama DENTRO de
   * la transacción de `ClientsService.create` (misma atomicidad). Devuelve el id a
   * publicar (PENDING con teléfono) o `null` si no hay nada que enviar (tipo
   * deshabilitado) o el mensaje quedó SKIPPED (cliente sin teléfono).
   */
  async enqueueWelcome(tx: TenantTx, tenantId: string, clientId: string): Promise<string | null> {
    const settings = effectiveSettings(await tx.tenantSettings.findUnique({ where: { tenantId } }));
    if (!settings.welcomeEnabled) return null;

    const [client, tenant] = await Promise.all([
      tx.client.findUnique({
        where: { id: clientId },
        select: { firstName: true, lastName: true, phone: true },
      }),
      tx.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
    ]);
    if (!client) return null;

    const text = renderWelcome({
      clientName: `${client.firstName} ${client.lastName}`,
      gymName: tenant?.name ?? 'el gimnasio',
    });
    return this.createOutboxMessage(tx, tenantId, {
      type: 'WELCOME',
      clientId,
      phone: client.phone,
      text,
    });
  }

  /**
   * Encola la confirmación de pago tras un cobro. Se llama DENTRO de la transacción
   * de `PaymentsService.collect`. Devuelve el id a publicar o `null`.
   */
  async enqueuePaymentConfirmation(
    tx: TenantTx,
    tenantId: string,
    data: PaymentConfirmationData,
  ): Promise<string | null> {
    const settings = effectiveSettings(await tx.tenantSettings.findUnique({ where: { tenantId } }));
    if (!settings.paymentConfirmationEnabled) return null;

    const client = await tx.client.findUnique({
      where: { id: data.clientId },
      select: { firstName: true, lastName: true, phone: true },
    });
    if (!client) return null;

    const text = renderPaymentConfirmation({
      clientName: `${client.firstName} ${client.lastName}`,
      planName: data.planName,
      amount: data.amount,
      endDate: toYmd(data.endDate),
      receiptNumber: data.receiptNumber,
    });
    return this.createOutboxMessage(tx, tenantId, {
      type: 'PAYMENT_CONFIRMATION',
      clientId: data.clientId,
      phone: client.phone,
      text,
    });
  }

  /**
   * Inserta una fila de outbox (WhatsApp). PENDING si hay teléfono válido; SKIPPED
   * (sin error duro) si el cliente no tiene teléfono. Devuelve el id solo si quedó
   * PENDING (hay algo que publicar).
   */
  private async createOutboxMessage(
    tx: TenantTx,
    tenantId: string,
    args: { type: MessageType; clientId: string; phone: string | null; text: string },
  ): Promise<string | null> {
    const toPhone = toWaMePhone(args.phone);
    const message = await tx.communicationMessage.create({
      data: {
        tenantId,
        type: args.type,
        channel: 'WHATSAPP',
        status: toPhone ? 'PENDING' : 'SKIPPED',
        clientId: args.clientId,
        toPhone,
        payload: { text: args.text } as Prisma.InputJsonValue,
        error: toPhone ? null : 'Cliente sin teléfono',
      },
      select: { id: true },
    });
    return toPhone ? message.id : null;
  }

  /** Publica el job de envío tras el commit del negocio (best-effort; el barredor cubre fallos). */
  async publishSend(tenantId: string, messageId: string): Promise<void> {
    await this.pgBoss.publish(QUEUE_WHATSAPP_SEND, { tenantId, messageId }, messageId);
  }

  // --- Envío (worker del job whatsapp-send) ----------------------------------

  /**
   * Envía un mensaje del outbox (handler del worker). Idempotente: no hace nada si
   * ya está SENT/SKIPPED. Elige proveedor según settings. Marca SENT (con id del
   * proveedor), o FAILED y relanza para que pg-boss reintente ante errores
   * transitorios del proveedor.
   */
  async send(tenantId: string, messageId: string): Promise<void> {
    await runWithTenant(tenantId, async () => {
      const message = await this.prisma.db.communicationMessage.findUnique({
        where: { id: messageId },
      });
      if (!message || message.status === 'SENT' || message.status === 'SKIPPED') return;

      if (!message.toPhone) {
        await this.prisma.db.communicationMessage.update({
          where: { id: messageId },
          data: { status: 'SKIPPED', error: 'Cliente sin teléfono' },
        });
        return;
      }

      const settings = effectiveSettings(
        await this.prisma.db.tenantSettings.findUnique({ where: { tenantId } }),
      );
      const useMeta = Boolean(
        settings.whatsappEnabled && settings.whatsappPhoneNumberId && settings.whatsappAccessToken,
      );
      const provider = useMeta ? this.meta : this.log;
      const text = (message.payload as { text?: string } | null)?.text ?? '';

      try {
        const result = await provider.send({
          baseUrl: this.config.get('WHATSAPP_API_BASE_URL'),
          phoneNumberId: settings.whatsappPhoneNumberId ?? '',
          // El token se guarda cifrado at-rest; se descifra solo en el punto de uso.
          accessToken: useMeta ? this.cipher.decrypt(settings.whatsappAccessToken ?? '') : '',
          toPhone: message.toPhone,
          templateName: message.templateName,
          text,
        });
        await this.prisma.db.communicationMessage.update({
          where: { id: messageId },
          data: {
            status: 'SENT',
            providerMessageId: result.providerMessageId ?? null,
            sentAt: new Date(),
            error: null,
          },
        });
      } catch (error) {
        await this.prisma.db.communicationMessage.update({
          where: { id: messageId },
          data: { status: 'FAILED', error: String(error).slice(0, 500) },
        });
        throw error;
      }
    });
  }

  // --- Recordatorios de vencimiento (job diario 8 AM) ------------------------

  /**
   * Crea los recordatorios de vencimiento del día para un negocio: membresías
   * ACTIVE cuyo `endDate − hoy` cae en un offset configurado (p. ej. [7, 1]). El
   * índice único `comm_reminder_dedup` evita reenviar el mismo offset/período
   * (colisión P2002 → se ignora). Publica los PENDING creados. Idempotente por día.
   */
  async enqueueExpirationReminders(tenantId: string): Promise<{ created: number }> {
    return runWithTenant(tenantId, async () => {
      const settings = effectiveSettings(
        await this.prisma.db.tenantSettings.findUnique({ where: { tenantId } }),
      );
      if (!settings.reminderEnabled || settings.reminderOffsetsDays.length === 0) {
        return { created: 0 };
      }

      const today = limaToday();
      const maxOffset = Math.max(...settings.reminderOffsetsDays);
      const offsets = new Set(settings.reminderOffsetsDays);
      const memberships = await this.prisma.db.membership.findMany({
        where: {
          tenantId,
          status: 'ACTIVE',
          endDate: { gte: today, lte: addDays(today, maxOffset) },
        },
        include: {
          plan: { select: { name: true } },
          client: { select: { firstName: true, lastName: true, phone: true } },
        },
      });

      const publishIds: string[] = [];
      for (const m of memberships) {
        const daysLeft = diffDays(m.endDate, today);
        if (!offsets.has(daysLeft)) continue;

        const toPhone = toWaMePhone(m.client.phone);
        const text = renderReminder({
          clientName: `${m.client.firstName} ${m.client.lastName}`,
          planName: m.plan.name,
          endDate: toYmd(m.endDate),
          daysLeft,
        });
        try {
          const created = await this.prisma.db.communicationMessage.create({
            data: {
              tenantId,
              type: 'EXPIRATION_REMINDER',
              channel: 'WHATSAPP',
              status: toPhone ? 'PENDING' : 'SKIPPED',
              clientId: m.clientId,
              membershipId: m.id,
              toPhone,
              periodEnd: m.endDate,
              reminderOffset: daysLeft,
              payload: { text } as Prisma.InputJsonValue,
              error: toPhone ? null : 'Cliente sin teléfono',
            },
            select: { id: true },
          });
          if (toPhone) publishIds.push(created.id);
        } catch (error) {
          // Dedup por período/offset (comm_reminder_dedup): ya existe, se ignora.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            continue;
          }
          throw error;
        }
      }

      for (const id of publishIds) await this.publishSend(tenantId, id);
      return { created: publishIds.length };
    });
  }

  /** Corre los recordatorios para todos los negocios (handler del schedule 8 AM). */
  async runRemindersForAllTenants(): Promise<void> {
    const tenantIds = await this.allTenantIds();
    let totalCreated = 0;
    for (const tenantId of tenantIds) {
      try {
        const { created } = await this.enqueueExpirationReminders(tenantId);
        totalCreated += created;
      } catch (error) {
        this.logger.error(`Recordatorios fallaron para el tenant ${tenantId}`, error as Error);
      }
    }
    this.logger.log(
      `Recordatorios de vencimiento: ${totalCreated} encolados en ${tenantIds.length} negocios.`,
    );
  }

  // --- Barredor del outbox (reencola PENDING atascados) ----------------------

  /**
   * Reencola los mensajes PENDING cuya publicación falló tras el commit (patrón
   * outbox). Para todos los negocios; corre en un schedule periódico.
   */
  async sweepPendingForAllTenants(): Promise<void> {
    let totalRequeued = 0;
    for (const tenantId of await this.allTenantIds()) {
      const ids = await runWithTenant(tenantId, async () => {
        const stale = await this.prisma.db.communicationMessage.findMany({
          where: {
            tenantId,
            status: 'PENDING',
            channel: 'WHATSAPP',
            // Evita competir con la publicación recién hecha tras el commit.
            createdAt: { lt: new Date(Date.now() - 60_000) },
          },
          select: { id: true },
          take: 200,
        });
        return stale.map((m) => m.id);
      });
      for (const id of ids) await this.publishSend(tenantId, id);
      totalRequeued += ids.length;
    }
    if (totalRequeued > 0) {
      this.logger.log(`Barredor de outbox: ${totalRequeued} mensajes PENDING reencolados.`);
    }
  }

  // --- Lista de contacto (wa.me, seguimiento manual) -------------------------

  /**
   * Lista de contacto para seguimiento manual por `wa.me`: por vencer, morosos y
   * riesgo de abandono (reutiliza `AccessService.followUp`), cada uno con su enlace
   * `wa.me` y mensaje prellenado. Sin costo de API (canal WA_ME).
   */
  async contactList(tenantId: string): Promise<ContactList> {
    const lists = await this.access.followUp(tenantId);
    const ids = new Set<string>();
    for (const item of [...lists.upcoming, ...lists.overdue, ...lists.atRisk]) {
      ids.add(item.clientId);
    }
    const clients = await this.prisma.db.client.findMany({
      where: { tenantId, id: { in: [...ids] } },
      select: { id: true, phone: true },
    });
    const phoneById = new Map(clients.map((c) => [c.id, c.phone]));

    const toContact = (item: FollowUpItem, text: string): ContactItem => {
      const phone = phoneById.get(item.clientId) ?? null;
      return {
        clientId: item.clientId,
        clientCode: item.clientCode,
        clientName: item.clientName,
        phone,
        waMeUrl: buildWaMeUrl(phone, text),
        planName: item.planName,
        endDate: item.endDate,
        state: item.state,
        daysSinceLastAttendance: item.daysSinceLastAttendance,
      };
    };

    return {
      upcoming: lists.upcoming.map((i) =>
        toContact(
          i,
          renderManualExpiring({
            clientName: i.clientName,
            planName: i.planName,
            endDate: i.endDate,
          }),
        ),
      ),
      overdue: lists.overdue.map((i) =>
        toContact(
          i,
          renderManualOverdue({
            clientName: i.clientName,
            planName: i.planName,
            endDate: i.endDate,
          }),
        ),
      ),
      atRisk: lists.atRisk.map((i) =>
        toContact(i, renderManualAtRisk({ clientName: i.clientName })),
      ),
    };
  }

  // --- Seguimiento de envíos automáticos -------------------------------------

  /** Resumen del seguimiento de envíos (conteos por tipo/estado + recientes). */
  async tracking(
    tenantId: string,
    { from, to }: CommunicationTrackingInput,
  ): Promise<MessageTrackingSummary> {
    const end = to ?? new Date();
    const start = from ?? new Date(end.getTime() - 30 * 86_400_000);
    const where = { tenantId, createdAt: { gte: start, lte: end } };

    const grouped = await this.prisma.db.communicationMessage.groupBy({
      by: ['type', 'status'],
      where,
      _count: { _all: true },
    });
    const byTypeStatus = emptyMatrix();
    let total = 0;
    for (const row of grouped) {
      byTypeStatus[row.type][row.status] = row._count._all;
      total += row._count._all;
    }

    const recent = await this.prisma.db.communicationMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { client: { select: { firstName: true, lastName: true } } },
    });

    return { from: start, to: end, total, byTypeStatus, recent: recent.map(toMessageView) };
  }

  // --- Settings de mensajería (owner) ----------------------------------------

  /** Settings de mensajería del negocio (sin exponer el access_token). */
  async getSettings(tenantId: string): Promise<TenantSettingsView> {
    const row = await this.prisma.db.tenantSettings.findUnique({ where: { tenantId } });
    if (row) return toTenantSettingsView(row);
    return {
      whatsappEnabled: DEFAULT_SETTINGS.whatsappEnabled,
      whatsappPhoneNumberId: DEFAULT_SETTINGS.whatsappPhoneNumberId,
      whatsappConfigured: false,
      reminderEnabled: DEFAULT_SETTINGS.reminderEnabled,
      reminderOffsetsDays: [...DEFAULT_SETTINGS.reminderOffsetsDays],
      welcomeEnabled: DEFAULT_SETTINGS.welcomeEnabled,
      paymentConfirmationEnabled: DEFAULT_SETTINGS.paymentConfirmationEnabled,
    };
  }

  /**
   * Actualiza los settings de mensajería (owner). Un `whatsappAccessToken` vacío
   * CONSERVA el token guardado (no se sobrescribe). El token nunca se audita.
   */
  async updateSettings(
    tenantId: string,
    userId: string,
    input: UpdateTenantSettingsInput,
  ): Promise<TenantSettingsView> {
    // Para habilitar WhatsApp o guardar un token se necesita la clave de cifrado:
    // el token se almacena cifrado at-rest y debe poder descifrarse al enviar.
    if (
      !this.cipher.isConfigured &&
      (input.whatsappEnabled || input.whatsappAccessToken !== undefined)
    ) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message:
          'Falta configurar la clave de cifrado (ENCRYPTION_KEY) para habilitar WhatsApp o guardar credenciales.',
      });
    }

    const base = {
      whatsappEnabled: input.whatsappEnabled,
      whatsappPhoneNumberId: input.whatsappPhoneNumberId ?? null,
      reminderEnabled: input.reminderEnabled,
      reminderOffsetsDays: input.reminderOffsetsDays,
      welcomeEnabled: input.welcomeEnabled,
      paymentConfirmationEnabled: input.paymentConfirmationEnabled,
    };
    // Un token nuevo se cifra antes de persistir; vacío/omitido conserva el guardado.
    const encryptedToken =
      input.whatsappAccessToken !== undefined
        ? this.cipher.encrypt(input.whatsappAccessToken)
        : null;
    const tokenPatch = encryptedToken !== null ? { whatsappAccessToken: encryptedToken } : {};

    return this.prisma.withTenant(tenantId, async (tx) => {
      const row = await tx.tenantSettings.upsert({
        where: { tenantId },
        create: {
          tenantId,
          ...base,
          whatsappAccessToken: encryptedToken,
        },
        update: { ...base, ...tokenPatch },
      });
      await this.audit.record(
        {
          action: 'settings.update',
          entity: 'tenant_settings',
          entityId: row.id,
          userId,
          metadata: {
            whatsappEnabled: input.whatsappEnabled,
            reminderEnabled: input.reminderEnabled,
            reminderOffsetsDays: input.reminderOffsetsDays,
          },
        },
        tx,
      );
      return toTenantSettingsView(row);
    });
  }

  // --- helpers ----------------------------------------------------------------

  /**
   * Ids de todos los negocios. La tabla `tenants` es registro (sin RLS): accesible
   * sin tenant en contexto, para que los jobs puedan iterar negocios.
   */
  private async allTenantIds(): Promise<string[]> {
    const tenants = await this.prisma.db.tenant.findMany({ select: { id: true } });
    return tenants.map((t) => t.id);
  }
}

/** Matriz de conteos (tipo × estado) inicializada en cero. */
function emptyMatrix(): Record<MessageType, Record<MessageStatus, number>> {
  const matrix = {} as Record<MessageType, Record<MessageStatus, number>>;
  for (const type of MESSAGE_TYPES) {
    const row = {} as Record<MessageStatus, number>;
    for (const status of MESSAGE_STATUSES) row[status] = 0;
    matrix[type] = row;
  }
  return matrix;
}
