import { describe, expect, it, vi } from 'vitest';
import { QUEUE_INVOICE_ISSUE } from '../jobs/queues.js';
import { BillingService } from './billing.service.js';

/**
 * Pruebas unitarias de la resiliencia del outbox de facturación (Fase 4), sin DB:
 * la política de reintentos con backoff al publicar y el barredor que reencola las
 * boletas PENDING atascadas. La ruta de emisión completa (reserva de correlativo,
 * fallo del OSE, compare-and-set) se cubre en la suite de integración.
 */
function makeService(overrides: {
  pgBoss?: Partial<{ publish: ReturnType<typeof vi.fn> }>;
  tenantIds?: string[];
  staleByTenant?: Record<string, { id: string }[]>;
}) {
  const publish = overrides.pgBoss?.publish ?? vi.fn().mockResolvedValue(undefined);
  const invoiceFindMany = vi.fn(
    async (args: {
      where: { tenantId: string; status?: string; createdAt?: { lt: Date } };
    }) => {
      return overrides.staleByTenant?.[args.where.tenantId] ?? [];
    },
  );
  const prisma = {
    db: {
      tenant: {
        findMany: vi.fn(async () => (overrides.tenantIds ?? []).map((id) => ({ id }))),
      },
      invoice: { findMany: invoiceFindMany },
    },
  } as unknown as ConstructorParameters<typeof BillingService>[0];

  const service = new BillingService(
    prisma,
    { record: vi.fn() } as never,
    { get: vi.fn() } as never,
    { isConfigured: false, encrypt: vi.fn(), decrypt: vi.fn() } as never,
    { publish } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, publish, invoiceFindMany };
}

describe('BillingService · resiliencia del outbox (unidad)', () => {
  describe('publishIssue', () => {
    it('publica con backoff exponencial: 5 reintentos arrancando en 10 s', async () => {
      const { service, publish } = makeService({});
      await service.publishIssue('t1', 'inv-1');
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish).toHaveBeenCalledWith(
        QUEUE_INVOICE_ISSUE,
        { tenantId: 't1', invoiceId: 'inv-1' },
        'inv-1', // singletonKey = invoiceId → dedup (no doble emisión del mismo job)
        { retryLimit: 5, retryDelay: 10, retryBackoff: true },
      );
    });
  });

  describe('sweepPendingForAllTenants', () => {
    it('reencola las boletas PENDING atascadas (>60 s) de cada tenant', async () => {
      const { service, publish, invoiceFindMany } = makeService({
        tenantIds: ['t1', 't2'],
        staleByTenant: { t1: [{ id: 'a' }, { id: 'b' }], t2: [{ id: 'c' }] },
      });

      await service.sweepPendingForAllTenants();

      // Un reencolado por boleta atascada, por tenant.
      expect(publish).toHaveBeenCalledTimes(3);
      expect(publish).toHaveBeenCalledWith(
        QUEUE_INVOICE_ISSUE,
        { tenantId: 't1', invoiceId: 'a' },
        'a',
        expect.objectContaining({ retryLimit: 5, retryBackoff: true }),
      );
      expect(publish).toHaveBeenCalledWith(
        QUEUE_INVOICE_ISSUE,
        { tenantId: 't2', invoiceId: 'c' },
        'c',
        expect.anything(),
      );

      // El filtro solo toma PENDING con antigüedad > 60 s (no pisa las recién encoladas
      // que el worker aún está procesando).
      const where = invoiceFindMany.mock.calls[0]?.[0]?.where;
      expect(where?.status).toBe('PENDING');
      const threshold = where?.createdAt?.lt as Date;
      const ageMs = Date.now() - threshold.getTime();
      expect(ageMs).toBeGreaterThanOrEqual(59_000);
      expect(ageMs).toBeLessThanOrEqual(61_000);
    });

    it('no publica nada cuando no hay boletas atascadas', async () => {
      const { service, publish } = makeService({ tenantIds: ['t1'], staleByTenant: {} });
      await service.sweepPendingForAllTenants();
      expect(publish).not.toHaveBeenCalled();
    });
  });
});
