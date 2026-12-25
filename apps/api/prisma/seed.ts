import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import {
  AccessResult,
  AttendanceMethod,
  CashSessionStatus,
  DocumentType,
  MembershipPlanKind,
  MessageChannel,
  MessageStatus,
  MessageType,
  PaymentMethod,
  PaymentStatus,
  PlanDurationUnit,
  PrismaClient,
  UserRole,
} from '../src/prisma/client.js';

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

const DEMO_USERS: ReadonlyArray<{
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
}> = [
  { email: 'owner@demo.com', firstName: 'Olivia', lastName: 'Owner', role: UserRole.OWNER },
  { email: 'admin@demo.com', firstName: 'Andrés', lastName: 'Admin', role: UserRole.ADMIN },
  {
    email: 'recepcion@demo.com',
    firstName: 'Rosa',
    lastName: 'Recepción',
    role: UserRole.RECEPTIONIST,
  },
];

const DEMO_PLANS: ReadonlyArray<{
  name: string;
  kind: MembershipPlanKind;
  durationUnit: PlanDurationUnit;
  durationValue: number;
  price: number;
}> = [
  {
    name: 'Pase diario',
    kind: MembershipPlanKind.DAILY_PASS,
    durationUnit: PlanDurationUnit.DAY,
    durationValue: 1,
    price: 15,
  },
  {
    name: 'Mensual',
    kind: MembershipPlanKind.TIME_BASED,
    durationUnit: PlanDurationUnit.MONTH,
    durationValue: 1,
    price: 100,
  },
  {
    name: 'Trimestral',
    kind: MembershipPlanKind.TIME_BASED,
    durationUnit: PlanDurationUnit.MONTH,
    durationValue: 3,
    price: 270,
  },
  {
    name: 'Semestral',
    kind: MembershipPlanKind.TIME_BASED,
    durationUnit: PlanDurationUnit.MONTH,
    durationValue: 6,
    price: 480,
  },
  {
    name: 'Anual',
    kind: MembershipPlanKind.TIME_BASED,
    durationUnit: PlanDurationUnit.MONTH,
    durationValue: 12,
    price: 850,
  },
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

  const tenant = await prisma.tenant.create({
    data: { name: 'Gimnasio Demo', slug: DEMO_SLUG },
  });

  // Settings de mensajería (Fase 3): WhatsApp deshabilitado → modo log local (sin
  // credenciales reales, que llegan en Fase 5); recordatorios en D-7 y D-1.
  await prisma.tenantSettings.create({
    data: {
      tenantId: tenant.id,
      whatsappEnabled: false,
      reminderEnabled: true,
      reminderOffsetsDays: [7, 1],
      welcomeEnabled: true,
      paymentConfirmationEnabled: true,
    },
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  let ownerUserId = '';
  for (const user of DEMO_USERS) {
    const created = await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: user.email } },
      update: {},
      create: { tenantId: tenant.id, passwordHash, ...user },
    });
    if (user.role === UserRole.OWNER) ownerUserId = created.id;
  }

  // Planes configurables del negocio.
  for (const plan of DEMO_PLANS) {
    await prisma.membershipPlan.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: plan.name } },
      update: {},
      create: { tenantId: tenant.id, ...plan },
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

  console.log(
    [
      'Seed completado.',
      `  Tenant (slug): ${DEMO_SLUG}`,
      `  Usuarios: ${DEMO_USERS.map((u) => `${u.email} (${u.role})`).join(', ')}`,
      `  Planes: ${DEMO_PLANS.map((p) => p.name).join(', ')}`,
      `  Clientes: ${DEMO_CLIENTS.length} (con 3 membresías: vigente, por vencer, vencida)`,
      '  Caja: 1 turno cerrado (historial) + 1 turno abierto con 3 cobros y 1 egreso',
      '  Asistencias: cliente constante + 1 cliente en riesgo de abandono',
      '  Comunicación: settings (WhatsApp en modo log) + 4 mensajes de muestra',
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
