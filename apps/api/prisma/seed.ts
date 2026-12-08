import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

// El seed usa la conexión owner (BYPASSRLS) para crear datos sin restricción de RLS.
const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL },
  },
});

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

async function main(): Promise<void> {
  const tenant = await prisma.tenant.upsert({
    where: { slug: DEMO_SLUG },
    update: {},
    create: { name: 'Gimnasio Demo', slug: DEMO_SLUG },
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  for (const user of DEMO_USERS) {
    await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: user.email } },
      update: {},
      create: { tenantId: tenant.id, passwordHash, ...user },
    });
  }

  console.log(
    [
      'Seed completado.',
      `  Tenant (slug): ${DEMO_SLUG}`,
      `  Usuarios: ${DEMO_USERS.map((u) => `${u.email} (${u.role})`).join(', ')}`,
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
