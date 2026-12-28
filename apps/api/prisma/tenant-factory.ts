import * as bcrypt from 'bcrypt';
import {
  MembershipPlanKind,
  PlanDurationUnit,
  UserRole,
  type PrismaClient,
} from '../src/prisma/client.js';

/** Planes por defecto con los que arranca un negocio nuevo (seed y onboarding). */
export const DEFAULT_PLANS: ReadonlyArray<{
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

export interface CreateTenantInput {
  slug: string;
  name: string;
  owner: { email: string; password: string; firstName: string; lastName: string };
  /** Activación de módulos opcionales (Fase 4). Por defecto, ambos desactivados. */
  modules?: { inventory?: boolean; billing?: boolean };
  /** Configuración de facturación del emisor (opcional). */
  billing?: { ruc?: string; legalName?: string; series?: string };
}

export interface CreateTenantResult {
  tenantId: string;
  ownerUserId: string;
}

/**
 * Crea la base de un negocio nuevo con la conexión owner (BYPASSRLS): tenant, su
 * `TenantSettings` (flags de módulo + config de mensajería/facturación por defecto),
 * el usuario owner (contraseña con bcrypt) y los planes por defecto. Reutilizado por
 * el seed demo y por el script de onboarding (DRY). Lanza si el slug ya existe.
 */
export async function createTenantBaseData(
  prisma: PrismaClient,
  input: CreateTenantInput,
): Promise<CreateTenantResult> {
  // Invariante única del servidor (billing.updateConfig / modules.update): no se
  // habilita Billing sin un RUC de emisor válido, o cada cobro/venta encolaría
  // boletas que fallan al emitir. Se refuerza también en el alta (seed/onboarding).
  if (input.modules?.billing && !/^\d{11}$/.test(input.billing?.ruc ?? '')) {
    throw new Error(
      'No se puede activar el módulo de facturación sin un RUC de emisor válido (11 dígitos).',
    );
  }

  const tenant = await prisma.tenant.create({
    data: { name: input.name, slug: input.slug },
  });

  await prisma.tenantSettings.create({
    data: {
      tenantId: tenant.id,
      // Mensajería (Fase 3): WhatsApp en modo log hasta tener credenciales (Fase 5).
      whatsappEnabled: false,
      reminderEnabled: true,
      reminderOffsetsDays: [7, 1],
      welcomeEnabled: true,
      paymentConfirmationEnabled: true,
      // Módulos opcionales (Fase 4).
      inventoryEnabled: input.modules?.inventory ?? false,
      billingEnabled: input.modules?.billing ?? false,
      billingRuc: input.billing?.ruc ?? null,
      billingLegalName: input.billing?.legalName ?? null,
      billingSeries: input.billing?.series ?? 'B001',
    },
  });

  const passwordHash = await bcrypt.hash(input.owner.password, 12);
  const owner = await prisma.user.create({
    data: {
      tenantId: tenant.id,
      email: input.owner.email,
      firstName: input.owner.firstName,
      lastName: input.owner.lastName,
      role: UserRole.OWNER,
      passwordHash,
    },
  });

  for (const plan of DEFAULT_PLANS) {
    await prisma.membershipPlan.create({ data: { tenantId: tenant.id, ...plan } });
  }

  return { tenantId: tenant.id, ownerUserId: owner.id };
}
