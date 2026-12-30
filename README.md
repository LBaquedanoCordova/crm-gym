# CRM Gimnasios Perú

> CRM web **multinegocio** (multi-tenant) para gimnasios en Perú. Un núcleo común y módulos activables por negocio; cada gimnasio es un cliente con suscripción mensual.

[![CI](https://github.com/LBaquedanoCordova/crm-gym/actions/workflows/ci.yml/badge.svg)](https://github.com/LBaquedanoCordova/crm-gym/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%3E%3D22-5FA04E?logo=node.js&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-11.9-F69220?logo=pnpm&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)
![License](https://img.shields.io/badge/license-propietario-lightgrey)

---

## Tabla de contenidos

- [Qué es](#qué-es)
- [Stack](#stack)
- [Estructura del monorepo](#estructura-del-monorepo)
- [Requisitos](#requisitos)
- [Quickstart (Docker)](#quickstart-docker)
- [Desarrollo local con pnpm (recomendado)](#desarrollo-local-con-pnpm-recomendado)
- [Inspección de la base de datos (PGAdmin 4)](#inspección-de-la-base-de-datos-pgadmin-4)
- [Acceso desde el navegador](#acceso-desde-el-navegador)
- [Scripts](#scripts)
- [Variables de entorno](#variables-de-entorno)
- [Autenticación y sesión](#autenticación-y-sesión)
- [Multi-tenancy (RLS)](#multi-tenancy-rls)
- [Seguridad](#seguridad)
- [Testing](#testing)
- [CI/CD](#cicd)
- [Convenciones](#convenciones)
- [Roadmap de fases](#roadmap-de-fases)
- [Documentación](#documentación)

---

## Qué es

CRM operativo para gimnasios pequeños y medianos: gestión de socios, membresías, cobros en caja, control de acceso, comunicación por WhatsApp y reportes. Se vende a terceros (cada gimnasio es un **tenant** aislado) con una mensualidad por el producto.

Objetivos de producto:

1. Accesible para gimnasios pequeños.
2. Beneficios reales (menos morosidad, más retención, menos trabajo manual).
3. Mensualidad por el producto.
4. Servicios externos a cargo del proveedor del CRM, **sin riesgo de sobregiro**.

> **Estado:** Fases 0 (fundación técnica), 1 (Clients + Memberships + Users), 2 (Payments/Caja + Access/Asistencia) y 3 (Communication/WhatsApp + Reports/Dashboard) completas. Ver [Roadmap de fases](#roadmap-de-fases).

---

## Stack

| Capa                  | Tecnología                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Monorepo              | pnpm workspaces · Node ≥ 22                                                                                      |
| Backend               | NestJS 12 (ESM) · tRPC 11 · TypeScript 6                                                                         |
| Base de datos         | PostgreSQL 17 · Prisma 6 (generador `prisma-client` + driver adapter `@prisma/adapter-pg`)                       |
| Multi-tenancy         | PostgreSQL Row-Level Security (RLS)                                                                              |
| Auth                  | `@nestjs/jwt` + `bcrypt` (sin Passport) · cookies httpOnly (access + refresh con rotación)                       |
| Frontend              | React 19 · Vite 8 · TanStack Router · @trpc/react-query · React Hook Form + Zod · shadcn/ui + Radix · Tailwind 4 |
| Contratos compartidos | `@crm-gym/shared` (schemas Zod + constantes de roles)                                                            |
| Testing               | Vitest (unit + integración RLS/auth contra Postgres real)                                                        |
| CI/CD                 | GitHub Actions · Docker                                                                                          |

La **API que consume la SPA es 100% tRPC** (login/refresh/logout incluidos). Las únicas superficies no-tRPC son la sonda de salud (`/health/*`) y, en fases futuras, webhooks de terceros.

---

## Estructura del monorepo

```
crm-gym/
├── apps/
│   ├── api/                 # Backend NestJS (ESM) + tRPC + Prisma
│   │   ├── prisma/          # schema.prisma, migraciones, seed
│   │   ├── prisma.config.ts # config Prisma: schema, seed y carga del .env raíz
│   │   ├── src/
│   │   │   ├── auth/        # login/refresh/logout, token & cookie services
│   │   │   ├── common/authz # matriz RBAC central (default-deny)
│   │   │   ├── prisma/      # PrismaService: extensión RLS + Unit of Work
│   │   │   ├── trpc/        # router raíz, contexto, middleware, rate-limit
│   │   │   ├── audit/       # AuditService (transaccional)
│   │   │   └── generated/   # Prisma Client generado (ignorado en git)
│   │   └── test/            # integración (RLS + auth) contra Postgres
│   └── web/                 # Frontend React + Vite (SPA)
│       └── src/
│           ├── features/    # auth, shell, home, team
│           ├── lib/         # cliente tRPC, refresh-link (auto-refresh)
│           └── router.tsx   # rutas + guards por rol
├── packages/
│   └── shared/              # @crm-gym/shared: contratos Zod + roles (ESM)
├── docker/postgres/         # init scripts (rol app_user, RLS) + SQL de CI
├── docs/                    # producto, arquitectura y plan de desarrollo
└── docker-compose.yml       # Postgres + API + Web para desarrollo local
```

```mermaid
flowchart LR
  shared["@crm-gym/shared<br/>(Zod + roles)"] --> api["apps/api<br/>NestJS · tRPC · Prisma"]
  shared --> web["apps/web<br/>React · Vite"]
  web -- "tRPC (/trpc)<br/>cookies httpOnly" --> api
  api -- "rol app_user<br/>(RLS)" --> db[("PostgreSQL<br/>RLS por tenant")]
  api -- "rol owner<br/>(migración/seed)" --> db
```

---

## Requisitos

- **Docker Desktop** (camino recomendado), **o**
- **Node ≥ 22** + **pnpm 11.9** + un **PostgreSQL 17** local para desarrollo sin Docker.

---

## Quickstart (Docker)

Levanta Postgres + API + Web con un comando:

```powershell
cp env.example .env
docker compose up --build
```

Luego aplica el seed (datos de prueba) en otra terminal:

```powershell
docker compose exec api pnpm db:seed
```

> Las migraciones se aplican solas al arrancar el contenedor `api` (`pnpm db:migrate` en su `CMD`). El seed se corre aparte porque solo se necesita una vez (es idempotente y no destructivo: si el tenant demo ya existe, es un no-op que no borra datos).

Servicios:

| Servicio   | URL                                | Nota                     |
| ---------- | ---------------------------------- | ------------------------ |
| Web (SPA)  | http://localhost:5173              | Vite dev server con HMR  |
| API (tRPC) | http://localhost:3000/trpc         | Consumida por la SPA     |
| Health     | http://localhost:3000/health/ready | Readiness (sin auth)     |
| Postgres   | localhost:5432                     | Usuario owner / app_user |

Detener y limpiar:

```powershell
docker compose down
```

Para borrar también los datos de Postgres (volumen):

```powershell
docker compose down -v
```

---

## Desarrollo local con pnpm (recomendado)

Para iterar en la app con HMR y debug nativos, corre **Postgres en Docker** y la **app con pnpm**. No necesitas instalar Postgres: el contenedor crea solo los roles (`crm_owner` con BYPASSRLS para migraciones/seed y `app_user` sujeto a RLS).

```powershell
docker compose up -d postgres
```

Inicialización (**primera vez**, sobre una base de datos vacía):

```powershell
pnpm install
cp env.example .env
pnpm db:migrate
pnpm db:seed
```

```powershell
pnpm dev
```

`pnpm dev` compila primero `@crm-gym/shared` y luego arranca API (puerto 3000) y Web (puerto 5173) en paralelo. El `.env` por defecto ya apunta a `localhost:5432`, así que no hay que editar las URLs.

> **El seed es un bootstrap de una sola vez.** En arranques posteriores corre solo `pnpm install` → `pnpm db:migrate` → `pnpm dev` (sin `pnpm db:seed`). `pnpm db:seed` es idempotente y **no destructivo**: si el tenant demo ya existe no toca nada (no-op seguro), así que re-ejecutarlo nunca borra tus datos. Para reconstruir desde cero —**borrando** todo— usa `pnpm exec prisma migrate reset` desde `apps/api` (solo desarrollo): hace drop, re-aplica migraciones y re-ejecuta el seed.

> La CLI de Prisma (`pnpm db:migrate` / `pnpm db:seed`) toma las variables del `.env` de la raíz del monorepo vía [`apps/api/prisma.config.ts`](apps/api/prisma.config.ts), por lo que funcionan desde el host sin exportar variables a mano. En Docker, `docker-compose` inyecta esas variables en el contenedor.

> Si antes levantaste el stack completo con Docker, libera los puertos del API y la Web antes de `pnpm dev`:
>
> ```powershell
> docker compose stop api web
> ```

### Totalmente nativo (sin Docker)

Requiere un **PostgreSQL 17** instalado. Crea los roles y la base una sola vez, como superusuario (`postgres`), con el script de bootstrap (idempotente):

```powershell
psql -U postgres -f scripts/db/bootstrap-local.sql
```

Luego, igual que arriba pero sin el contenedor: `pnpm install`, `cp env.example .env`, `pnpm db:migrate`, `pnpm db:seed` (solo la primera vez), `pnpm dev`.

---

## Inspección de la base de datos (PGAdmin 4)

Funciona en cualquiera de los modos (Docker, híbrido o nativo): Postgres escucha en `localhost:5432`. En PGAdmin crea una conexión con:

| Campo    | Valor            |
| -------- | ---------------- |
| Host     | `localhost`      |
| Port     | `5432`           |
| Database | `crm_gym`        |
| Username | `crm_owner`      |
| Password | `owner_password` |

Conéctate como `crm_owner` (owner, BYPASSRLS) para ver las filas de **todos** los tenants al inspeccionar las tablas (`tenants`, `users`, `refresh_tokens`, `audit_logs`, y las de fases siguientes). El rol `app_user` queda filtrado por RLS según el tenant de la sesión, así que no sirve para inspección libre.

---

## Acceso desde el navegador

1. Con el stack arriba (Docker o local), abre **http://localhost:5173**.
2. Inicia sesión con un usuario del seed (tenant de prueba, slug `demo-gym`):

   | Rol       | Email                | Contraseña     |
   | --------- | -------------------- | -------------- |
   | Owner     | `owner@demo.com`     | `Password123!` |
   | Admin     | `admin@demo.com`     | `Password123!` |
   | Recepción | `recepcion@demo.com` | `Password123!` |

   > Los valores exactos del seed están en [`apps/api/prisma/seed.ts`](apps/api/prisma/seed.ts). Úsalos solo en desarrollo.

3. El Owner y el Admin ven la sección **Equipo** (`/team`); la Recepción no (el guard de rol redirige a inicio).

> La SPA vive en **http://localhost:5173**. El API (http://localhost:3000) no tiene página en `/`: abrir `http://localhost:3000/` devuelve `{"statusCode":404}` — es lo esperado. El API solo expone `/trpc` (la consume la SPA) y las sondas `/health/live` · `/health/ready`.

---

## Scripts

Desde la raíz del repo:

| Script             | Qué hace                                                    |
| ------------------ | ----------------------------------------------------------- |
| `pnpm dev`         | Compila `shared` y arranca API + Web en paralelo            |
| `pnpm build`       | Compila los tres paquetes (`shared` → `api` → `web`)        |
| `pnpm lint`        | ESLint en todo el monorepo (incluye reglas de hooks y a11y) |
| `pnpm typecheck`   | `tsc --noEmit` en API y Web                                 |
| `pnpm test`        | Tests unitarios (Vitest) en API y Web                       |
| `pnpm db:generate` | Genera el Prisma Client                                     |
| `pnpm db:migrate`  | Aplica migraciones (rol owner)                              |
| `pnpm db:seed`     | Puebla datos demo (solo primera vez; idempotente, no borra) |
| `pnpm db:studio`   | Abre Prisma Studio                                          |

> `pnpm db:migrate` (`prisma migrate deploy`) es **forward-only y no destructivo**: aplica solo las migraciones pendientes (historial en `_prisma_migrations`) y nunca borra datos. Con el esquema intacto y sin migraciones nuevas es un no-op; los datos creados desde la web se conservan. Para reconstruir desde cero —**borrando** los datos— usa `prisma migrate reset` (solo desarrollo): hace drop, re-aplica las migraciones y re-ejecuta el seed. Las migraciones de este proyecto son solo estructura (DDL), no insertan datos: tras un drop manual del esquema, los datos demo solo vuelven con `pnpm db:seed`.

Tests de integración (requieren Postgres):

```powershell
pnpm --filter @crm-gym/api test:int
```

---

## Variables de entorno

Se definen en `.env` (copia de `env.example`). Resumen:

| Variable                                   | Propósito                                                                                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                             | Conexión de runtime (rol `app_user`, sujeto a RLS)                                                                                  |
| `DATABASE_MIGRATION_URL`                   | Conexión de migración/seed (rol owner, BYPASSRLS)                                                                                   |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Secretos JWT (≥ 32 chars, distintos entre sí)                                                                                       |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL`       | Vida del access (~15m) y refresh (7d)                                                                                               |
| `WEB_ORIGIN`                               | Origen del SPA (CORS con credenciales)                                                                                              |
| `COOKIE_DOMAIN` / `COOKIE_SECURE`          | Dominio y flag Secure de las cookies                                                                                                |
| `TRUST_PROXY`                              | Saltos de proxy de confianza para derivar la IP real (0 local, 1 tras proxy)                                                        |
| `ENCRYPTION_KEY`                           | Clave AES-256-GCM (base64, 32 bytes) para cifrar el `access_token` de WhatsApp at-rest; opcional, requerida para habilitar WhatsApp |
| `POSTGRES_*`                               | Credenciales de Postgres para docker-compose                                                                                        |
| `VITE_API_URL`                             | Endpoint tRPC para el navegador                                                                                                     |

> `.env` nunca se versiona; `env.example` sí (es la plantilla).

---

## Autenticación y sesión

Auth propio (sin Passport): `@nestjs/jwt` firma los tokens y `bcrypt` hashea las contraseñas. Access y refresh viajan en **cookies httpOnly** (`SameSite=Lax`, `Secure` en producción), nunca en JavaScript.

```mermaid
sequenceDiagram
  participant B as Navegador (SPA)
  participant A as API (tRPC)
  participant D as Postgres
  B->>A: auth.login (tenantSlug, email, password)
  A->>D: verifica credenciales + guarda hash del refresh
  A-->>B: Set-Cookie access (~15m) + refresh (7d)
  Note over B,A: el access expira
  B->>A: query cualquiera → 401 UNAUTHORIZED
  B->>A: auth.refresh (refresh-link, deduplicado)
  A->>D: rota: revoca el refresh viejo, crea uno nuevo
  A-->>B: Set-Cookie access + refresh nuevos
  B->>A: reintenta la query original → OK
```

Puntos clave:

- **Rotación + revocación:** cada `refresh` revoca el token usado y emite uno nuevo (hash guardado en `RefreshToken`).
- **Detección de reuso (robo de token):** si llega un refresh ya revocado o con hash que no cuadra, se **revoca toda la familia de sesión** del usuario y se audita `auth.refresh_reuse_detected`.
- **Auto-refresh transparente en el front:** un `TRPCLink` detecta el 401, llama a `auth.refresh` una sola vez (deduplicado) y reintenta la operación; si el refresh falla, limpia el estado y manda a `/login`.
- **Trade-off conocido:** el access no se revoca en logout (TTL corto ≤ 15 min). Denylist de access tokens → fase futura.

---

## Multi-tenancy (RLS)

Una sola base de datos; cada tabla con scope de tenant tiene RLS `ENABLE`+`FORCE`. El aislamiento lo garantiza **PostgreSQL**, no solo el código.

- El JWT lleva `tenantId`; el contexto tRPC lo deja en un `AsyncLocalStorage`.
- Una **extensión de Prisma Client** abre una transacción interactiva, fija `set_config('app.current_tenant', $tenantId, true)` (LOCAL, por transacción) y re-despacha la operación sobre esa conexión. Tras el COMMIT la conexión vuelve limpia al pool.
- **Fail-closed:** sin contexto de tenant, la policy devuelve 0 filas (`NULLIF(current_setting(...), '')`), no un error.
- **Dos roles de BD:** `app_user` (runtime, sujeto a RLS) y owner (migración/seed, BYPASSRLS).
- **Unit of Work (`PrismaService.withTenant`):** las mutaciones que deben commitear junto a su auditoría comparten una sola transacción.

---

## Seguridad

| Capa                 | Mecanismo                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| AuthN/AuthZ          | Procedimientos base tRPC (`publicProcedure`, `protectedProcedure`, `actionProcedure(action)`)                 |
| RBAC                 | Matriz central `common/authz/permissions.ts`, **default-deny**                                                |
| Aislamiento de datos | PostgreSQL RLS por tenant (backstop a nivel de datos)                                                         |
| Rate limiting        | Límite por IP en `login`/`refresh` + límite baseline en todo `/trpc` (store en memoria; distribuido → Fase 5) |
| Contraseñas          | `bcrypt`                                                                                                      |
| CORS                 | Estricto, solo `WEB_ORIGIN`, con credenciales                                                                 |
| CSRF                 | `SameSite=Lax` + CORS estricto (suficiente en Fase 0; token CSRF explícito → Fase 6)                          |
| Validación           | Zod en cada procedimiento tRPC                                                                                |
| Auditoría            | `AuditService` transaccional (el cambio y su registro commitean juntos)                                       |

El frontend replica los chequeos con guards `beforeLoad` (UX); **el servidor siempre revalida**.

---

## Testing

- **Unit (Vitest):** servicios de password/token, autorización (401 sin sesión, 403 sin rol), guards del front, auto-refresh link.
- **Integración (Vitest + Postgres real):**
  - RLS: acceso cruzado entre tenants bloqueado.
  - Auth: login, rotación de refresh, revocación de familia por reuso, logout idempotente.
  - Clientes: soft-delete (desactivar/reactivar, oculto por defecto) y conflicto de documento.
  - Membresías: pausa real (congelar/reanudar) que extiende el vencimiento.
  - Usuarios: anti-escalación de rol OWNER y revocación de sesión en reset/desactivación.
  - Caja/pagos: cobro atómico (activa membresía + recibo), caja obligatoria, arqueo que cuadra, anulación que deja de contar, cierre idempotente y confirmación de pago encolada (outbox) en la misma transacción.
  - Acceso/asistencia: validación de vigencia (vigente/gracia/vencido/sin membresía), check-in por QR y listas de seguimiento (morosos, riesgo de abandono).
  - Comunicación (Fase 3): outbox de bienvenida, envío en modo log, recordatorios con dedup por período y settings sin exponer el token.
  - Reportes (Fase 3): ingresos/retención/clientes/morosidad/asistencia/caja, **comparativo por período** (actual vs período anterior equivalente), normalización diaria de membresías (EXPIRED + auto-reanudación) y exportación Excel/CSV/PDF en base64.
  - Comunicación (Fase 3): cifrado at-rest del `access_token` de WhatsApp (`secret-cipher`) y guardado que exige `ENCRYPTION_KEY`.
  - Inventario/Facturación (Fase 4): CRUD de productos, venta atómica y anulación que restaura stock, outbox de boleta (PENDING→ISSUED, fallo→FAILED+reintento, correlativo sin huecos), gating de módulo; anulación de cobro de membresía **simétrica con su boleta** (cancela una `PENDING`, bloquea una `ISSUED`); y la invariante de RUC en la activación por servidor **y en el alta** (`createTenantBaseData`).
- **E2E (Playwright):** flujo feliz de UI (login → dashboard con KPIs); flujos de Fase 3 por rol (owner ve el reporte comparativo y la configuración de comunicación; recepción no ve las pestañas financieras ni la configuración); y flujos de Fase 4 (owner gestiona catálogo y ve Facturación/Configuración; recepción vende pero no gestiona; **venta real → recibo → stock descontado → anulación desde Caja → stock restaurado**). La matriz cross-module completa se amplía en Fase 6.

```powershell
pnpm test                               # unit (API + Web)
pnpm --filter @crm-gym/api test:int     # integración (necesita Postgres)
pnpm test:e2e                           # E2E Playwright (necesita Postgres + seed)
```

---

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`), con jobs separados que comparten una acción composite (`.github/actions/setup`):

- **Prettier** / **ESLint** / **Typecheck** / **Unit tests + build**: checks rápidos sin BD, en paralelo.
- **Integration (RLS + auth)**: levanta Postgres, crea el rol `app_user`, migra (RLS + GRANTs) y corre los tests de integración. Depende de `typecheck` (fail-fast).
- **E2E (Playwright)**: levanta Postgres, migra, siembra el seed demo y corre el flujo feliz de UI (login → dashboard). Depende de `typecheck`; sube el reporte como artefacto.
- **Docker build**: construye las imágenes de API y web con caché de capas GHA (`type=gha`). Depende de lint/typecheck/unit.
- **Security**: `dependency-review` en PRs (corta dependencias vulnerables) + `pnpm audit` informativo.
- `concurrency` con `cancel-in-progress`: un push nuevo sobre la misma rama cancela la corrida anterior.

La rama `main` está protegida: requiere PR y que todos los checks estén en verde (y la rama al día) antes del merge. Los E2E cross-module se amplían en Fase 6; el deploy a Railway (CD) llega en Fase 5.

---

## Convenciones

- **Comunicación en español (Perú); código, nombres y arquitectura en inglés.**
- **Conventional commits** (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`), un commit por unidad de trabajo.
- No se crean ni modifican archivos fuera de `docs/` sin confirmación (ver `CLAUDE.md`).

---

## Roadmap de fases

| Fase | Nombre                                                  | Estado       |
| ---- | ------------------------------------------------------- | ------------ |
| 0    | Fundación técnica (auth, multi-tenancy, CI/CD, entorno) | ✅ Completa  |
| 1    | Clients + Memberships + Users                           | ✅ Completa  |
| 2    | Payments/Cash + Access/Attendance                       | ✅ Completa  |
| 3    | Communication (WhatsApp) + Reports/Dashboard            | ✅ Completa  |
| 4    | Módulos opcionales (Inventory, Billing, onboarding)     | ✅ Completa  |
| 5    | Deploy + Production (Railway, backups, hardening)       | ⏳ Siguiente |
| 6    | Refinamiento global + QA (E2E, performance, OWASP)      | —            |

Detalle en [`docs/plan-desarrollo.md`](docs/plan-desarrollo.md).

---

## Documentación

- [`docs/definicion-producto.md`](docs/definicion-producto.md) — definición de producto (plan único).
- [`docs/arquitectura-tecnica.md`](docs/arquitectura-tecnica.md) — stack, arquitectura y decisiones técnicas.
- [`docs/plan-desarrollo.md`](docs/plan-desarrollo.md) — fases, testing y buenas prácticas.
- [`CLAUDE.md`](CLAUDE.md) — reglas del proyecto para asistentes de IA.
