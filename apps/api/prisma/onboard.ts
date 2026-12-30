import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/prisma/client.js';
import { createTenantBaseData } from './tenant-factory.js';

/**
 * Script de onboarding por terminal (Fase 4): da de alta un negocio nuevo (tenant +
 * owner + planes por defecto + módulos configurados), sin UI. Usa la conexión owner
 * (BYPASSRLS, igual que el seed). Es idempotente/seguro: aborta si el slug ya existe,
 * sin tocar datos. No puebla datos demo; es para altas reales.
 *
 * Uso:
 *   pnpm --filter @crm-gym/api onboard -- \
 *     --slug=mi-gym --name="Mi Gimnasio" \
 *     --owner-email=owner@mi-gym.pe --owner-password='ClaveSegura123!' \
 *     [--owner-first-name=Nombre --owner-last-name=Apellido] \
 *     [--modules=inventory,billing] [--ruc=20123456789 --legal-name="Mi Gimnasio SAC"]
 */

// Carga el .env (mismo criterio que prisma.config.ts: la CLI corre con cwd=apps/api).
for (const envPath of [
  resolve(process.cwd(), '..', '..', '.env'),
  resolve(process.cwd(), '.env'),
]) {
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

/** Parsea `--key=value` y `--key value` desde argv. */
function parseArgs(argv: string[]): Map<string, string> {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq !== -1) {
      args.set(token.slice(2, eq), token.slice(eq + 1));
    } else {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args.set(token.slice(2), next);
        i += 1;
      } else {
        args.set(token.slice(2), 'true');
      }
    }
  }
  return args;
}

function requireArg(args: Map<string, string>, key: string): string {
  const value = args.get(key);
  if (!value || value === 'true') {
    throw new Error(`Falta el argumento requerido --${key}.`);
  }
  return value;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  const slug = requireArg(args, 'slug');
  const name = requireArg(args, 'name');
  const ownerEmail = requireArg(args, 'owner-email');
  const ownerPassword = requireArg(args, 'owner-password');

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error('El slug debe ser minúsculas, números y guiones (p. ej. mi-gym).');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail)) {
    throw new Error('El correo del owner no es válido.');
  }
  if (ownerPassword.length < 8) {
    throw new Error('La contraseña del owner debe tener al menos 8 caracteres.');
  }

  const modules = (args.get('modules') ?? '')
    .split(',')
    .map((m) => m.trim().toLowerCase())
    .filter(Boolean);
  const inventory = modules.includes('inventory');
  const billing = modules.includes('billing');

  // Activar facturación exige un RUC de emisor válido (misma invariante que el
  // servidor): sin él, las boletas fallarían al emitir. Se valida aquí para dar un
  // mensaje claro por terminal antes de tocar la BD.
  if (billing && !/^\d{11}$/.test(args.get('ruc') ?? '')) {
    throw new Error(
      'Para activar --modules=billing debes pasar --ruc con 11 dígitos (RUC del emisor).',
    );
  }

  const connectionString = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Falta DATABASE_MIGRATION_URL o DATABASE_URL para el onboarding.');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    const existing = await prisma.tenant.findUnique({ where: { slug } });
    if (existing) {
      throw new Error(`Ya existe un negocio con el slug "${slug}". Elige otro.`);
    }

    const result = await createTenantBaseData(prisma, {
      slug,
      name,
      owner: {
        email: ownerEmail,
        password: ownerPassword,
        firstName: args.get('owner-first-name') ?? 'Owner',
        lastName: args.get('owner-last-name') ?? name,
      },
      modules: { inventory, billing },
      billing: {
        ruc: args.get('ruc'),
        legalName: args.get('legal-name'),
        series: args.get('series'),
      },
    });

    console.log(
      [
        'Negocio creado.',
        `  Tenant: ${name} (slug: ${slug}, id: ${result.tenantId})`,
        `  Owner: ${ownerEmail}`,
        `  Módulos: inventory=${inventory}, billing=${billing}`,
        '  Planes por defecto creados.',
      ].join('\n'),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
