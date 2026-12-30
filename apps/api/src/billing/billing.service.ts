import { Injectable, Logger } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { InvoiceStatus, UpdateBillingConfigInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { SecretCipherService } from '../common/crypto/secret-cipher.service.js';
import { PgBossService } from '../jobs/pg-boss.service.js';
import { QUEUE_INVOICE_ISSUE } from '../jobs/queues.js';
import { ModulesService } from '../platform/modules.service.js';
import { Prisma } from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';
import { runWithTenant } from '../prisma/tenant-context.js';
import { limaToday } from '../common/utils/time.js';
import { buildBoletaPayload, type BoletaLineInput } from './boleta-format.js';
import {
  LogInvoiceProvider,
  OseInvoiceProvider,
  type EmitInvoiceResult,
} from './invoice.provider.js';
import {
  toBillingConfigView,
  toInvoiceView,
  type BillingConfigView,
  type InvoiceView,
} from './billing.view.js';

/** Timeout (ms) para la llamada al OSE: corta un OSE colgado (resiliencia). */
const OSE_TIMEOUT_MS = 15_000;

/** Datos mínimos para encolar la boleta de un pago (membresía o venta). */
export interface EnqueueInvoiceData {
  paymentId: string;
  clientId: string | null;
  total: number;
}

/**
 * Facturación electrónica (Fase 4, módulo Billing). Patrón OUTBOX + resiliencia: la
 * boleta se crea PENDING en la MISMA transacción del cobro/venta y un worker de
 * pg-boss la emite vía el `InvoiceProvider` (OSE) con reintentos; un fallo del OSE
 * nunca tumba la caja ni la venta (el recibo interno siempre está disponible).
 *
 * Integridad del correlativo SUNAT: la serie-número se asigna al EMITIR dentro de la
 * misma transacción que la llamada al OSE — si el OSE falla, la transacción revierte
 * (incluida la reserva del número) y pg-boss reintenta, sin dejar huecos. A la escala
 * de un gimnasio (bajo volumen) mantener la transacción abierta durante la llamada
 * (acotada por timeout) es aceptable; la reconciliación fina es hardening de Fase 5.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly cipher: SecretCipherService,
    private readonly pgBoss: PgBossService,
    private readonly ose: OseInvoiceProvider,
    private readonly log: LogInvoiceProvider,
    private readonly modules: ModulesService,
  ) {}

  // --- Encolado (outbox, dentro de la transacción del cobro/venta) -----------

  /**
   * Encola la boleta de un pago (membresía o venta de productos). Se llama DENTRO de
   * la transacción del cobro/venta. Devuelve el id a publicar, o `null` si no hay
   * boleta que emitir (facturación desactivada, o sin cliente con documento → el
   * recibo interno sigue disponible). Idempotente: si el pago ya tiene boleta, la
   * reutiliza (replay de un cobro idempotente).
   */
  async enqueueInvoice(
    tx: TenantTx,
    tenantId: string,
    data: EnqueueInvoiceData,
  ): Promise<string | null> {
    const settings = await tx.tenantSettings.findUnique({
      where: { tenantId },
      select: { billingEnabled: true },
    });
    if (!settings?.billingEnabled) return null;

    const existing = await tx.invoice.findUnique({
      where: { paymentId: data.paymentId },
      select: { id: true },
    });
    if (existing) return existing.id;

    if (!data.clientId) return null; // venta walk-in sin cliente → recibo interno
    const client = await tx.client.findUnique({
      where: { id: data.clientId },
      select: { firstName: true, lastName: true, documentType: true, documentNumber: true },
    });
    if (!client?.documentNumber) return null; // sin documento no hay boleta

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        paymentId: data.paymentId,
        status: 'PENDING',
        clientDocumentType: client.documentType,
        clientDocument: client.documentNumber,
        clientName: `${client.firstName} ${client.lastName}`,
        total: new Prisma.Decimal(data.total),
      },
      select: { id: true },
    });
    return invoice.id;
  }

  /**
   * Publica el job de emisión tras el commit del cobro/venta. Configura reintentos
   * con backoff exponencial (resiliencia ante un OSE caído/lento): 5 reintentos
   * arrancando en 10 s (10→20→40→80→160 s). Agotados, el `issue()` deja la boleta
   * FAILED (reencolable a mano). El barredor cubre fallos de publicación.
   */
  async publishIssue(tenantId: string, invoiceId: string): Promise<void> {
    await this.pgBoss.publish(QUEUE_INVOICE_ISSUE, { tenantId, invoiceId }, invoiceId, {
      retryLimit: 5,
      retryDelay: 10,
      retryBackoff: true,
    });
  }

  // --- Emisión (worker del job invoice-issue) --------------------------------

  /**
   * Emite una boleta del outbox (handler del worker). Idempotente (no hace nada si ya
   * está ISSUED/VOIDED). Errores de configuración (facturación off, sin RUC) marcan
   * FAILED sin relanzar (no tiene sentido reintentar hasta corregir la config, pero
   * queda visible y reintentable a mano). Errores transitorios del OSE marcan FAILED
   * y RELANZAN para que pg-boss reintente con backoff.
   *
   * La llamada al OSE corre FUERA de toda transacción (idempotente por paymentId): una
   * petición de red de hasta 15 s ya no retiene el lock de la fila `tenant_settings`
   * que la caja también usa para reservar recibos (antes bloqueaba cada cobro/venta del
   * negocio). El correlativo SUNAT se reserva en una tx corta y se PERSISTE en la propia
   * boleta antes de emitir; un reintento reusa EL MISMO número ya enviado al OSE, sin
   * descuadres ni huecos.
   */
  async issue(tenantId: string, invoiceId: string): Promise<void> {
    await runWithTenant(tenantId, async () => {
      const invoice = await this.prisma.db.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice || invoice.status === 'ISSUED' || invoice.status === 'VOIDED') return;

      const settings = await this.prisma.db.tenantSettings.findUnique({ where: { tenantId } });
      if (!settings?.billingEnabled) {
        await this.markFailed(invoiceId, 'La facturación está desactivada para este negocio.');
        return;
      }
      if (!settings.billingRuc) {
        await this.markFailed(invoiceId, 'Falta configurar el RUC del emisor.');
        return;
      }

      const tenant = await this.prisma.db.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true },
      });
      const lines = await this.buildLines(tenantId, invoice.paymentId);
      if (lines.length === 0) {
        await this.markFailed(invoiceId, 'El pago no tiene conceptos facturables.');
        return;
      }

      // 1) Reserva del correlativo en una tx CORTA (sin red) y lo persiste en la boleta
      //    mientras sigue PENDING. Si ya tenía número (reintento tras fallo del OSE), se
      //    reutiliza el mismo — el que ya se envió al OSE — evitando descuadres y huecos.
      let series = invoice.series;
      let number = invoice.number;
      if (number == null) {
        const reserved = await this.prisma.withTenant(tenantId, async (tx) => {
          const counter = await tx.tenantSettings.update({
            where: { tenantId },
            data: { billingNextNumber: { increment: 1 } },
            select: { billingNextNumber: true, billingSeries: true },
          });
          const n = counter.billingNextNumber - 1;
          const s = counter.billingSeries;
          const res = await tx.invoice.updateMany({
            // Emisible = aún no ISSUED/VOIDED (PENDING recién encolada o FAILED reintentada).
            where: { id: invoiceId, tenantId, status: { in: ['PENDING', 'FAILED'] }, number: null },
            data: { series: s, number: n },
          });
          return res.count === 1 ? { series: s, number: n } : null;
        });
        if (!reserved) return; // la boleta dejó de ser emisible (anulada/emitida) → no emitir
        series = reserved.series;
        number = reserved.number;
      }

      // 2) Emisión al OSE FUERA de transacción (idempotente por paymentId).
      const useOse = Boolean(settings.billingOseToken);
      const baseUrl = settings.billingOseBaseUrl ?? this.config.get('OSE_API_BASE_URL');
      const boleta = buildBoletaPayload({
        series: series!,
        number: number!,
        // Fecha de emisión en día calendario de Lima (no UTC): una venta de la noche
        // no se fecha al día siguiente en la boleta.
        issueDate: limaToday(),
        emitter: {
          ruc: settings.billingRuc,
          legalName: settings.billingLegalName ?? tenant?.name ?? 'Negocio',
        },
        customer: {
          documentType: invoice.clientDocumentType ?? 'DNI',
          documentNumber: invoice.clientDocument ?? '',
          name: invoice.clientName,
        },
        lines,
      });

      let result: EmitInvoiceResult;
      try {
        const provider = useOse ? this.ose : this.log;
        result = await provider.emitBoleta({
          baseUrl,
          accessToken: useOse ? this.cipher.decrypt(settings.billingOseToken ?? '') : '',
          idempotencyKey: invoice.paymentId,
          boleta,
          timeoutMs: OSE_TIMEOUT_MS,
        });
      } catch (error) {
        // El número queda reservado en la boleta: el reintento reusa el mismo (sin
        // hueco ni descuadre con SUNAT). Marca FAILED y RELANZA para que pg-boss
        // reintente con backoff.
        await this.markFailed(invoiceId, String(error).slice(0, 500));
        throw error;
      }

      // 3) Finaliza ISSUED en una tx CORTA con compare-and-set: solo si sigue PENDING
      //    (no pisa una anulación concurrente).
      await this.prisma.withTenant(tenantId, async (tx) => {
        const done = await tx.invoice.updateMany({
          where: { id: invoiceId, tenantId, status: { in: ['PENDING', 'FAILED'] } },
          data: {
            status: 'ISSUED',
            providerInvoiceId: result.providerInvoiceId,
            cdr: (result.cdr ?? undefined) as Prisma.InputJsonValue | undefined,
            issuedAt: new Date(),
            error: null,
          },
        });
        if (done.count === 1) {
          await this.audit.record(
            {
              action: 'invoice.issue',
              entity: 'invoice',
              entityId: invoiceId,
              metadata: { series, number, total: Number(invoice.total) },
            },
            tx,
          );
        } else {
          // Emitida en el OSE pero ya no PENDING (anulación concurrente, caso raro): la
          // baja ante SUNAT se gestiona por nota de crédito (fase posterior).
          this.logger.warn(
            `Boleta ${invoiceId} emitida en el OSE pero ya no estaba PENDING (posible anulación concurrente); requiere reconciliación.`,
          );
        }
      });
    });
  }

  private async buildLines(tenantId: string, paymentId: string): Promise<BoletaLineInput[]> {
    const payment = await this.prisma.db.payment.findFirst({
      where: { id: paymentId, tenantId },
      include: {
        plan: { select: { name: true } },
        membership: { include: { plan: { select: { name: true } } } },
        productSale: { include: { items: true } },
      },
    });
    if (!payment) return [];

    if (payment.kind === 'PRODUCT' && payment.productSale) {
      return payment.productSale.items.map((item) => ({
        description: item.productName,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
      }));
    }
    const planName = payment.plan?.name ?? payment.membership?.plan.name ?? 'Membresía';
    return [{ description: planName, quantity: 1, unitPrice: Number(payment.amount) }];
  }

  private async markFailed(invoiceId: string, error: string): Promise<void> {
    await this.prisma.db.invoice.update({
      where: { id: invoiceId },
      data: { status: 'FAILED', error },
    });
  }

  // --- Barredor del outbox (reencola PENDING atascados) ----------------------

  /** Reencola las boletas PENDING cuya publicación falló tras el commit (schedule). */
  async sweepPendingForAllTenants(): Promise<void> {
    let requeued = 0;
    for (const tenantId of await this.allTenantIds()) {
      const ids = await runWithTenant(tenantId, async () => {
        const stale = await this.prisma.db.invoice.findMany({
          where: {
            tenantId,
            status: 'PENDING',
            createdAt: { lt: new Date(Date.now() - 60_000) },
          },
          select: { id: true },
          take: 200,
        });
        return stale.map((i) => i.id);
      });
      for (const id of ids) await this.publishIssue(tenantId, id);
      requeued += ids.length;
    }
    if (requeued > 0) this.logger.log(`Barredor de boletas: ${requeued} reencoladas.`);
  }

  // --- Config de facturación (owner) + consulta de boletas -------------------

  getConfig(tenantId: string): Promise<BillingConfigView> {
    return this.prisma.db.tenantSettings
      .findUnique({ where: { tenantId } })
      .then(toBillingConfigView);
  }

  async updateConfig(
    tenantId: string,
    userId: string,
    input: UpdateBillingConfigInput,
  ): Promise<BillingConfigView> {
    // Guardar un token del OSE exige la clave de cifrado (se almacena cifrado at-rest).
    if (!this.cipher.isConfigured && input.oseToken !== undefined && input.oseToken !== '') {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message:
          'Falta configurar la clave de cifrado (ENCRYPTION_KEY) para guardar el token del OSE.',
      });
    }

    // Validar contra el valor que REALMENTE se escribe (el del formulario), no contra
    // el RUC previo: el guardado reemplaza la config con lo enviado (la UI precarga los
    // valores guardados), así que activar exige un RUC presente en el payload. De lo
    // contrario, enviar billingEnabled=true sin RUC validaría contra el previo pero
    // persistiría null, dejando la facturación activa sin RUC (boletas FAILED).
    if (input.billingEnabled && !input.ruc) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Configura el RUC del emisor antes de activar la facturación.',
      });
    }

    const base = {
      billingEnabled: input.billingEnabled,
      billingRuc: input.ruc ?? null,
      billingLegalName: input.legalName ?? null,
      billingSeries: input.series,
      billingOseBaseUrl: input.oseBaseUrl ?? null,
    };
    const encryptedToken =
      input.oseToken !== undefined && input.oseToken !== ''
        ? this.cipher.encrypt(input.oseToken)
        : null;
    const tokenPatch = encryptedToken !== null ? { billingOseToken: encryptedToken } : {};

    return this.prisma.withTenant(tenantId, async (tx) => {
      const row = await tx.tenantSettings.upsert({
        where: { tenantId },
        create: { tenantId, ...base, billingOseToken: encryptedToken },
        update: { ...base, ...tokenPatch },
      });
      await this.audit.record(
        {
          action: 'billing.updateConfig',
          entity: 'tenant_settings',
          entityId: row.id,
          userId,
          metadata: { billingEnabled: input.billingEnabled, series: input.series },
        },
        tx,
      );
      return toBillingConfigView(row);
    });
  }

  async listInvoices(tenantId: string, status?: InvoiceStatus): Promise<InvoiceView[]> {
    // Lectura gateada por módulo (defensa en profundidad): con Billing apagado la API
    // no devuelve boletas, aunque el RBAC del rol lo permita. La config (config.get) y
    // la reemisión de una fallida (retry, corrección) quedan sin gate a propósito.
    await this.modules.requireEnabled(tenantId, 'billing');
    const invoices = await this.prisma.db.invoice.findMany({
      where: { tenantId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return invoices.map(toInvoiceView);
  }

  /** Reemite manualmente una boleta FAILED (owner/admin): vuelve a PENDING y publica. */
  async retry(tenantId: string, userId: string, invoiceId: string): Promise<InvoiceView> {
    const invoice = await this.prisma.db.invoice.findFirst({ where: { id: invoiceId, tenantId } });
    if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Boleta no encontrada.' });
    if (invoice.status !== 'FAILED') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Solo se puede reintentar una boleta fallida.',
      });
    }
    const updated = await this.prisma.withTenant(tenantId, async (tx) => {
      const row = await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: 'PENDING', error: null },
      });
      await this.audit.record(
        { action: 'invoice.retry', entity: 'invoice', entityId: invoiceId, userId },
        tx,
      );
      return row;
    });
    await this.publishIssue(tenantId, invoiceId);
    return toInvoiceView(updated);
  }

  private async allTenantIds(): Promise<string[]> {
    const tenants = await this.prisma.db.tenant.findMany({ select: { id: true } });
    return tenants.map((t) => t.id);
  }
}
