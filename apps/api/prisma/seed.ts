import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { DocumentType, MembershipPlanKind, PrismaClient, UserRole } from '../src/prisma/client.js';

// El seed usa la conexión owner (BYPASSRLS) para crear datos sin restricción de RLS.
const connectionString = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('Falta DATABASE_MIGRATION_URL o DATABASE_URL para ejecutar el seed.');
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const DEMO_SLUG = 'demo-gym';
const DEMO_PASSWORD = 'Password123!';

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
  durationDays: number;
  price: number;
}> = [
  { name: 'Pase diario', kind: MembershipPlanKind.DAILY_PASS, durationDays: 1, price: 15 },
  { name: 'Mensual', kind: MembershipPlanKind.TIME_BASED, durationDays: 30, price: 100 },
  { name: 'Trimestral', kind: MembershipPlanKind.TIME_BASED, durationDays: 90, price: 270 },
  { name: 'Semestral', kind: MembershipPlanKind.TIME_BASED, durationDays: 180, price: 480 },
  { name: 'Anual', kind: MembershipPlanKind.TIME_BASED, durationDays: 365, price: 850 },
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

async function main(): Promise<void> {
  const tenant = await prisma.tenant.upsert({
    where: { slug: DEMO_SLUG },
    update: {},
    create: { name: 'Gimnasio Demo', slug: DEMO_SLUG },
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

  // Clientes demo.
  const clients = [];
  for (const client of DEMO_CLIENTS) {
    const row = await prisma.client.upsert({
      where: {
        tenantId_documentType_documentNumber: {
          tenantId: tenant.id,
          documentType: client.documentType,
          documentNumber: client.documentNumber,
        },
      },
      update: {},
      create: { tenantId: tenant.id, accessCode: randomUUID(), ...client },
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
    { clientIndex: 0, startOffset: -10, endOffset: 20 }, // vigente
    { clientIndex: 1, startOffset: -27, endOffset: 3 }, // por vencer
    { clientIndex: 2, startOffset: -35, endOffset: -5 }, // vencida/morosa
  ];
  for (const m of membershipPlans) {
    const client = clients[m.clientIndex];
    const existing = await prisma.membership.findFirst({ where: { clientId: client.id } });
    if (existing) continue;
    await prisma.membership.create({
      data: {
        tenantId: tenant.id,
        clientId: client.id,
        planId: monthly.id,
        startDate: utcDay(today, m.startOffset),
        endDate: utcDay(today, m.endOffset),
        status: 'ACTIVE',
        priceAgreed: monthly.price,
        frozenDaysUsed: 0,
        createdById: ownerUserId || null,
      },
    });
  }

  console.log(
    [
      'Seed completado.',
      `  Tenant (slug): ${DEMO_SLUG}`,
      `  Usuarios: ${DEMO_USERS.map((u) => `${u.email} (${u.role})`).join(', ')}`,
      `  Planes: ${DEMO_PLANS.map((p) => p.name).join(', ')}`,
      `  Clientes: ${DEMO_CLIENTS.length} (con 3 membresías: vigente, por vencer, vencida)`,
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
