import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import {
  AccessResult,
  AttendanceMethod,
  CashSessionStatus,
  DocumentType,
  InvoiceStatus,
  MessageChannel,
  MessageStatus,
  MessageType,
  PaymentKind,
  PaymentMethod,
  PaymentStatus,
  PrismaClient,
  UserRole,
} from '../src/prisma/client.js';
import { createTenantBaseData, DEFAULT_PLANS } from './tenant-factory.js';

// El seed usa la conexión owner (BYPASSRLS) para crear datos sin restricción de RLS.
const connectionString = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('Falta DATABASE_MIGRATION_URL o DATABASE_URL para ejecutar el seed.');
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const DEMO_SLUG = 'demo-gym';
const DEMO_PASSWORD = 'Password123!';

/**
 * El seed solo puebla el tenant demo cuando no existe; nunca borra ni modifica
 * datos existentes. Aun así, sembrar datos demo en una BD de producción es
 * indeseable, así que abortamos de forma explícita bajo `NODE_ENV=production`.
 */
function assertSafeToSeed(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('El seed no puede ejecutarse con NODE_ENV=production (puebla datos demo).');
  }
}

const DEMO_OWNER = {
  email: 'owner@demo.com',
  firstName: 'Olivia',
  lastName: 'Owner',
} as const;

/** Usuarios adicionales (el owner lo crea `createTenantBaseData`). */
const DEMO_EXTRA_USERS: ReadonlyArray<{
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
}> = [
  { email: 'admin@demo.com', firstName: 'Andrés', lastName: 'Admin', role: UserRole.ADMIN },
  {
    email: 'recepcion@demo.com',
    firstName: 'Rosa',
    lastName: 'Recepción',
    role: UserRole.RECEPTIONIST,
  },
];

/** Productos de muestra (Fase 4). Uno arranca con stock bajo para ver la alerta. */
const DEMO_PRODUCTS: ReadonlyArray<{
  name: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
}> = [
  { name: 'Botella de agua 500ml', price: 3, stock: 48, lowStockThreshold: 10 },
  { name: 'Proteína (scoop)', price: 8, stock: 30, lowStockThreshold: 5 },
  { name: 'Toalla de gimnasio', price: 25, stock: 4, lowStockThreshold: 5 },
  { name: 'Guantes de entrenamiento', price: 35, stock: 12, lowStockThreshold: 3 },
];

const DEMO_CLIENTS: ReadonlyArray<{
  firstName: string;
  lastName: string;
  documentType: DocumentType;
  documentNumber: string;
  phone?: string;
  email?: string;
}> = [
  {
    firstName: 'Carlos',
    lastName: 'Ramírez',
    documentType: DocumentType.DNI,
    documentNumber: '40123456',
    phone: '987654321',
    email: 'carlos@demo.com',
  },
  {
    firstName: 'María',
    lastName: 'Flores',
    documentType: DocumentType.DNI,
    documentNumber: '41234567',
    phone: '987000111',
  },
  {
    firstName: 'José',
    lastName: 'Torres',
    documentType: DocumentType.CE,
    documentNumber: '001234567',
  },
  {
    firstName: 'Lucía',
    lastName: 'Díaz',
    documentType: DocumentType.DNI,
    documentNumber: '42345678',
  },
  {
    firstName: 'Pedro',
    lastName: 'Castro',
    documentType: DocumentType.DNI,
    documentNumber: '43456789',
  },
  {
    firstName: 'Ana',
    lastName: 'Vega',
    documentType: DocumentType.PASSPORT,
    documentNumber: 'PE123456',
  },
];

const today = new Date();
const utcDay = (base: Date, offsetDays: number): Date =>
  new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + offsetDays));
// Instante con hora (UTC) para asistencias y cobros; útil para "horas pico".
const utcAt = (base: Date, offsetDays: number, hour: number): Date =>
  new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + offsetDays, hour),
  );

/**
 * Datos demo de la Fase 2: un turno de caja cerrado (historial), un turno
 * abierto con cobros y un egreso, y asistencias (incluido un cliente en riesgo
 * de abandono) para alimentar las estadísticas y las listas de seguimiento.
 * Idempotente: si ya existe un turno de caja para el tenant, no hace nada.
 */
async function seedCashAndAttendance(
  tenantId: string,
  ownerUserId: string,
  clients: ReadonlyArray<{ id: string }>,
  membershipByClient: ReadonlyMap<number, { id: string; planId: string; start: Date; end: Date }>,
  monthlyPrice: number,
): Promise<void> {
  const existingSession = await prisma.cashRegisterSession.findFirst({ where: { tenantId } });
  if (existingSession) return;

  const openedById = ownerUserId || null;

  // Turno cerrado de ayer (para el historial de arqueos).
  await prisma.cashRegisterSession.create({
    data: {
      tenantId,
      status: CashSessionStatus.CLOSED,
      openingAmount: 100,
      openedById,
      openedAt: utcAt(today, -1, 8),
      closedById: openedById,
      closedAt: utcAt(today, -1, 22),
      countedCashAmount: 100,
      expectedCashAmount: 100,
      difference: 0,
      closingNotes: 'Cierre sin diferencias.',
    },
  });

  // Turno abierto de hoy, con cobros y un egreso.
  const openSession = await prisma.cashRegisterSession.create({
    data: {
      tenantId,
      status: CashSessionStatus.OPEN,
      openingAmount: 150,
      openedById,
      openedAt: utcAt(today, 0, 8),
      openingNotes: 'Apertura del turno de la mañana.',
    },
  });

  const payments: ReadonlyArray<{
    clientIndex: number;
    method: PaymentMethod;
    receiptNumber: number;
    hour: number;
  }> = [
    { clientIndex: 0, method: PaymentMethod.CASH, receiptNumber: 1, hour: 9 },
    { clientIndex: 1, method: PaymentMethod.YAPE, receiptNumber: 2, hour: 10 },
    { clientIndex: 2, method: PaymentMethod.CASH, receiptNumber: 3, hour: 11 },
  ];
  for (const payment of payments) {
    const info = membershipByClient.get(payment.clientIndex);
    await prisma.payment.create({
      data: {
        tenantId,
        cashSessionId: openSession.id,
        clientId: clients[payment.clientIndex].id,
        membershipId: info?.id ?? null,
        planId: info?.planId ?? null,
        periodStart: info?.start ?? null,
        periodEnd: info?.end ?? null,
        amount: monthlyPrice,
        method: payment.method,
        status: PaymentStatus.COMPLETED,
        receiptNumber: payment.receiptNumber,
        collectedById: openedById,
        createdAt: utcAt(today, 0, payment.hour),
      },
    });
  }

  await prisma.cashExpense.create({
    data: {
      tenantId,
      cashSessionId: openSession.id,
      amount: 20,
      reason: 'Compra de útiles de limpieza',
      createdById: openedById,
      createdAt: utcAt(today, 0, 12),
    },
  });

  // Asistencias: cliente 0 constante (varias recientes) y cliente 1 en riesgo
  // (última asistencia hace más de una semana).
  const attendances: ReadonlyArray<{
    clientIndex: number;
    offsetDays: number;
    hour: number;
    method: AttendanceMethod;
  }> = [
    { clientIndex: 0, offsetDays: 0, hour: 9, method: AttendanceMethod.QR },
    { clientIndex: 0, offsetDays: -1, hour: 18, method: AttendanceMethod.MANUAL },
    { clientIndex: 0, offsetDays: -2, hour: 19, method: AttendanceMethod.QR },
    { clientIndex: 0, offsetDays: -3, hour: 7, method: AttendanceMethod.QR },
    { clientIndex: 1, offsetDays: -10, hour: 20, method: AttendanceMethod.MANUAL },
  ];
  for (const attendance of attendances) {
    await prisma.attendance.create({
      data: {
        tenantId,
        clientId: clients[attendance.clientIndex].id,
        membershipId: membershipByClient.get(attendance.clientIndex)?.id ?? null,
        checkedInAt: utcAt(today, attendance.offsetDays, attendance.hour),
        method: attendance.method,
        result: AccessResult.ALLOWED,
        derivedState: 'ACTIVE',
        recordedById: openedById,
      },
    });
  }
}

/**
 * Datos demo de comunicación (Fase 3): algunos `CommunicationMessage` de muestra
 * para poblar el panel de seguimiento de envíos (bienvenida y confirmación
 * enviadas en modo log; un recordatorio pendiente y uno omitido sin teléfono).
 * Idempotente: no hace nada si el tenant ya tiene mensajes.
 */
async function seedCommunication(
  tenantId: string,
  clients: ReadonlyArray<{
    id: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
  }>,
  membershipByClient: ReadonlyMap<number, { id: string; end: Date }>,
): Promise<void> {
  const existing = await prisma.communicationMessage.findFirst({ where: { tenantId } });
  if (existing) return;

  const toPhone = (phone?: string | null): string | null =>
    phone ? (phone.length === 9 ? `51${phone}` : phone) : null;

  await prisma.communicationMessage.create({
    data: {
      tenantId,
      type: MessageType.WELCOME,
      channel: MessageChannel.WHATSAPP,
      status: MessageStatus.SENT,
      clientId: clients[0].id,
      toPhone: toPhone(clients[0].phone),
      payload: { text: `¡Hola ${clients[0].firstName}! Bienvenido a Gimnasio Demo.` },
      providerMessageId: 'log:seed-welcome',
      sentAt: utcAt(today, -1, 9),
      createdAt: utcAt(today, -1, 9),
    },
  });

  await prisma.communicationMessage.create({
    data: {
      tenantId,
      type: MessageType.PAYMENT_CONFIRMATION,
      channel: MessageChannel.WHATSAPP,
      status: MessageStatus.SENT,
      clientId: clients[0].id,
      toPhone: toPhone(clients[0].phone),
      payload: { text: `Hola ${clients[0].firstName}, confirmamos tu pago. ¡Gracias!` },
      providerMessageId: 'log:seed-payment',
      sentAt: utcAt(today, 0, 9),
      createdAt: utcAt(today, 0, 9),
    },
  });

  const reminderMembership = membershipByClient.get(1);
  if (reminderMembership) {
    await prisma.communicationMessage.create({
      data: {
        tenantId,
        type: MessageType.EXPIRATION_REMINDER,
        channel: MessageChannel.WHATSAPP,
        status: MessageStatus.PENDING,
        clientId: clients[1].id,
        membershipId: reminderMembership.id,
        toPhone: toPhone(clients[1].phone),
        periodEnd: reminderMembership.end,
        reminderOffset: 1,
        payload: { text: `Hola ${clients[1].firstName}, tu membresía vence mañana.` },
        createdAt: utcAt(today, 0, 8),
      },
    });
  }

  await prisma.communicationMessage.create({
    data: {
      tenantId,
      type: MessageType.EXPIRATION_REMINDER,
      channel: MessageChannel.WHATSAPP,
      status: MessageStatus.SKIPPED,
      clientId: clients[2].id,
      membershipId: membershipByClient.get(2)?.id ?? null,
      toPhone: null,
      error: 'Cliente sin teléfono',
      payload: { text: 'Recordatorio no enviado (cliente sin teléfono).' },
      createdAt: utcAt(today, -1, 8),
    },
  });
}

/**
 * Datos demo del módulo Inventory (Fase 4): catálogo de productos (uno con stock
 * bajo), una venta de ejemplo en el turno abierto (Payment kind=PRODUCT + ítems, con
 * descuento de stock) y su boleta emitida en modo log (para poblar la pantalla de
 * boletas). Idempotente: no hace nada si el tenant ya tiene productos.
 */
async function seedInventory(
  tenantId: string,
  ownerUserId: string,
  clients: ReadonlyArray<{
    id: string;
    firstName: string;
    lastName: string;
    documentType: DocumentType;
    documentNumber: string;
  }>,
): Promise<void> {
  const existing = await prisma.product.findFirst({ where: { tenantId } });
  if (existing) return;

  const products = [];
  for (const product of DEMO_PRODUCTS) {
    products.push(await prisma.product.create({ data: { tenantId, ...product } }));
  }

  const openSession = await prisma.cashRegisterSession.findFirst({
    where: { tenantId, status: CashSessionStatus.OPEN },
  });
  if (!openSession) return;

  const water = products[0];
  const quantity = 2;
  const total = Number(water.price) * quantity;
  const agg = await prisma.payment.aggregate({
    _max: { receiptNumber: true },
    where: { tenantId },
  });
  const receiptNumber = (agg._max.receiptNumber ?? 0) + 1;
  const buyer = clients[0];

  const payment = await prisma.payment.create({
    data: {
      tenantId,
      cashSessionId: openSession.id,
      clientId: buyer.id,
      amount: total,
      method: PaymentMethod.CASH,
      status: PaymentStatus.COMPLETED,
      kind: PaymentKind.PRODUCT,
      receiptNumber,
      collectedById: ownerUserId || null,
      createdAt: utcAt(today, 0, 13),
      productSale: {
        create: {
          tenantId,
          items: {
            create: [
              {
                tenantId,
                productId: water.id,
                productName: water.name,
                quantity,
                unitPrice: water.price,
                lineTotal: total,
              },
            ],
          },
        },
      },
    },
  });
  await prisma.product.update({
    where: { id: water.id },
    data: { stock: { decrement: quantity } },
  });

  // Boleta emitida en modo log (sin OSE real): puebla la pantalla de boletas.
  await prisma.invoice.create({
    data: {
      tenantId,
      paymentId: payment.id,
      status: InvoiceStatus.ISSUED,
      series: 'B001',
      number: 1,
      clientDocumentType: buyer.documentType,
      clientDocument: buyer.documentNumber,
      clientName: `${buyer.firstName} ${buyer.lastName}`,
      total,
      providerInvoiceId: 'log:seed-sale',
      cdr: { status: 'ACCEPTED', simulated: true },
      issuedAt: utcAt(today, 0, 13),
    },
  });
  await prisma.tenantSettings.update({
    where: { tenantId },
    data: { billingNextNumber: 2 },
  });
}

async function main(): Promise<void> {
  assertSafeToSeed();

  // Guard de idempotencia: el seed solo hace bootstrap de una BD vacía. Si el
  // tenant demo ya existe, no toca nada y termina, preservando todos sus datos
  // (incluidos los creados desde la web). Así el seed es seguro de re-ejecutar y
  // nunca destruye datos. Como solo siembra sobre un tenant nuevo, los códigos de
  // cliente quedan deterministas (C-0001…) sin riesgo de colisión con el índice
  // único @@unique([tenantId, code]). Para reconstruir desde cero, usar
  // `prisma migrate reset` (solo desarrollo).
  const existingTenant = await prisma.tenant.findUnique({ where: { slug: DEMO_SLUG } });
  if (existingTenant) {
    console.log(
      `El tenant demo (slug: ${DEMO_SLUG}) ya existe; el seed no modifica datos existentes.`,
    );
    return;
  }

  // Base del negocio (tenant + settings + owner + planes). El seed demo arranca con
  // Inventory y Billing ACTIVOS (Fase 4) para ver las pantallas de inmediato; el OSE
  // corre en modo log (sin credenciales reales, que llegan en Fase 5).
  const { tenantId, ownerUserId } = await createTenantBaseData(prisma, {
    slug: DEMO_SLUG,
    name: 'Gimnasio Demo',
    owner: { ...DEMO_OWNER, password: DEMO_PASSWORD },
    modules: { inventory: true, billing: true },
    billing: { ruc: '20123456789', legalName: 'Gimnasio Demo SAC', series: 'B001' },
  });
  const tenant = { id: tenantId };

  // Usuarios adicionales (admin, recepción) con la misma contraseña demo.
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  for (const user of DEMO_EXTRA_USERS) {
    await prisma.user.create({
      data: { tenantId: tenant.id, passwordHash, ...user },
    });
  }

  const monthly = await prisma.membershipPlan.findFirstOrThrow({
    where: { tenantId: tenant.id, name: 'Mensual' },
  });

  // Clientes demo (con código corto por negocio: C-0001, C-0002, …).
  const clients = [];
  for (const [index, client] of DEMO_CLIENTS.entries()) {
    const code = `C-${String(index + 1).padStart(4, '0')}`;
    // El tenant acaba de crearse (el guard de idempotencia garantizó que no existía),
    // por lo que no hay clientes previos: creamos directamente con el código
    // correlativo determinista (C-0001…) y un accessCode UUID inadivinable para el
    // flujo público de acceso. La unicidad por tenant la garantiza
    // @@unique([tenantId, code]).
    const row = await prisma.client.create({
      data: { tenantId: tenant.id, code, accessCode: randomUUID(), ...client },
    });
    clients.push(row);
  }

  // Membresías en distintos estados para probar la lógica de vencimientos:
  // vigente, por vencer (dentro del umbral) y vencida/morosa.
  const membershipPlans: ReadonlyArray<{
    clientIndex: number;
    startOffset: number;
    endOffset: number;
  }> = [
    { clientIndex: 0, startOffset: -23, endOffset: 7 }, // por vencer en D-7 (recordatorio)
    { clientIndex: 1, startOffset: -29, endOffset: 1 }, // por vencer en D-1 (recordatorio)
    { clientIndex: 2, startOffset: -35, endOffset: -5 }, // vencida/morosa
  ];
  // Membresía por índice de cliente (para enlazar cobros y asistencias), con su
  // plan y período (para que los pagos demo queden sincronizados con el historial).
  const membershipByClient = new Map<
    number,
    { id: string; planId: string; start: Date; end: Date }
  >();
  for (const m of membershipPlans) {
    const client = clients[m.clientIndex];
    const start = utcDay(today, m.startOffset);
    const end = utcDay(today, m.endOffset);
    const existing = await prisma.membership.findFirst({ where: { clientId: client.id } });
    if (existing) {
      membershipByClient.set(m.clientIndex, {
        id: existing.id,
        planId: existing.planId,
        start: existing.startDate,
        end: existing.endDate,
      });
      continue;
    }
    const created = await prisma.membership.create({
      data: {
        tenantId: tenant.id,
        clientId: client.id,
        planId: monthly.id,
        startDate: start,
        endDate: end,
        status: 'ACTIVE',
        priceAgreed: monthly.price,
        frozenDaysUsed: 0,
        createdById: ownerUserId || null,
      },
    });
    membershipByClient.set(m.clientIndex, { id: created.id, planId: monthly.id, start, end });
  }

  await seedCashAndAttendance(
    tenant.id,
    ownerUserId,
    clients,
    membershipByClient,
    Number(monthly.price),
  );

  await seedCommunication(tenant.id, clients, membershipByClient);

  await seedInventory(tenant.id, ownerUserId, clients);

  // El seed crea pagos con `receiptNumber` explícito (1..N). Avanza el contador por
  // tenant para que el primer cobro/venta real reserve N+1 y no colisione con el
  // índice único [tenantId, receiptNumber]. Espejo del `billingNextNumber`.
  const receiptAgg = await prisma.payment.aggregate({
    _max: { receiptNumber: true },
    where: { tenantId: tenant.id },
  });
  await prisma.tenantSettings.update({
    where: { tenantId: tenant.id },
    data: { receiptNextNumber: (receiptAgg._max.receiptNumber ?? 0) + 1 },
  });

  const allUsers = [
    { email: DEMO_OWNER.email, role: UserRole.OWNER },
    ...DEMO_EXTRA_USERS.map((u) => ({ email: u.email, role: u.role })),
  ];
  console.log(
    [
      'Seed completado.',
      `  Tenant (slug): ${DEMO_SLUG}`,
      `  Usuarios: ${allUsers.map((u) => `${u.email} (${u.role})`).join(', ')}`,
      `  Planes: ${DEFAULT_PLANS.map((p) => p.name).join(', ')}`,
      `  Clientes: ${DEMO_CLIENTS.length} (con 3 membresías: vigente, por vencer, vencida)`,
      '  Caja: 1 turno cerrado (historial) + 1 turno abierto con 3 cobros y 1 egreso',
      '  Asistencias: cliente constante + 1 cliente en riesgo de abandono',
      '  Comunicación: settings (WhatsApp en modo log) + 4 mensajes de muestra',
      `  Inventory + Billing activos: ${DEMO_PRODUCTS.length} productos + 1 venta con boleta (modo log)`,
      `  Contraseña (solo dev): ${DEMO_PASSWORD}`,
    ].join('\n'),
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
