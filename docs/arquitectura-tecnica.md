# Arquitectura técnica — CRM Gimnasios

> Decisiones técnicas confirmadas en la fase de selección de tecnologías (2026-12-04). Solo contiene las tecnologías elegidas, sin comparativas ni alternativas descartadas.

## 1. Stack overview

| Component            | Technology                                                                      |
| -------------------- | ------------------------------------------------------------------------------- |
| Architecture pattern | Modular monolith                                                                |
| Multi-tenancy        | Row-level security (RLS)                                                        |
| Backend              | NestJS (TypeScript, ESM)                                                        |
| Database             | PostgreSQL                                                                      |
| ORM                  | Prisma                                                                          |
| API                  | tRPC (API de la aplicación 100% tRPC)                                           |
| Frontend             | React + Vite (SPA)                                                              |
| Auth                 | `@nestjs/jwt` (sin Passport) + cookies httpOnly (access + refresh con rotación) |
| Job queue            | pg-boss                                                                         |
| WhatsApp             | Meta Cloud API (directa)                                                        |
| SUNAT invoicing      | OSE vía API REST                                                                |
| Reports              | ExcelJS + PDFKit                                                                |
| Infrastructure       | Railway (São Paulo)                                                             |
| Deployment           | Docker + GitHub Actions CI/CD                                                   |
| Backups              | Railway managed + pg_dump → Cloudflare R2                                       |
| Security             | Helmet + Throttler + bcrypt + CORS + Zod + RBAC (matriz central) + Audit log    |
| Testing              | Vitest (api y web); integración RLS + auth contra Postgres real                 |

> **Nota de versiones (Fase 0):** NestJS 12 (ESM puro), Prisma 6, TypeScript 6.0.3 fijo en todo el monorepo, tRPC 11, React 19 + Vite 8. NestJS 12 se distribuye como ESM, por lo que el backend es un proyecto ESM nativo (`"type": "module"`, `nodenext`) y el runner de tests es Vitest (no Jest) en ambos paquetes.

> **Contratos compartidos (Fase 0):** el paquete `@crm-gym/shared` (ESM, compilado con `tsc`) contiene los contratos que back y front deben compartir sin duplicar: el schema Zod de login y las constantes/derivados de roles (`ROLES`, `ROLE_LABELS`, `TEAM_MANAGER_ROLES`). Evita que el schema de validación o la lista de roles se desincronicen entre `apps/api` y `apps/web`. El orden de build topológico (`shared` antes que `api`/`web`) lo resuelve pnpm; los scripts de raíz compilan `shared` primero.

---

## 2. Architecture pattern — Modular monolith

Una sola aplicación desplegable con módulos internos bien delimitados. Cada módulo encapsula su dominio (controller, service, repository, DTOs) y se comunica con otros módulos a través de interfaces definidas.

**Por qué se eligió:** balance entre simplicidad de despliegue (un solo proceso) y separación de responsabilidades. Permite extraer módulos a microservicios en el futuro si la escala lo requiere.
**Ventaja:** un solo deploy, un solo repo, debugging directo.
**Desventaja:** los módulos comparten proceso — un error no controlado puede afectar todo el sistema.

### Modules

| Module        | Type               | Responsibility                                |
| ------------- | ------------------ | --------------------------------------------- |
| Clients       | Core               | Registro de clientes, historial, código QR    |
| Memberships   | Core               | Planes, precios, congelamiento, vencimiento   |
| Payments      | Core               | Caja, registro de pagos, arqueo diario        |
| Billing       | Optional/Activable | Boleta electrónica SUNAT vía OSE              |
| Access        | Core               | Validación de ingreso, registro de asistencia |
| Communication | Core               | Mensajes automáticos por WhatsApp             |
| Reports       | Core               | Dashboard, exportación a Excel/CSV y PDF      |
| Users         | Core               | Autenticación, roles, audit log               |
| Inventory     | Optional/Activable | Catálogo de productos, stock, ventas          |
| Platform      | Core               | Gestión de tenants, configuración, onboarding |

### Modelos de dominio — Fase 2 (Payments/Access)

Payments y Access se implementan reutilizando los patrones del núcleo (RLS por `withTenant`, auditoría atómica en la misma transacción, vistas/mappers `Decimal → number`, estado de membresía derivado en lectura). Modelos nuevos (ver `apps/api/prisma/schema.prisma`):

- **CashRegisterSession** — turno de caja: `openingAmount`, `openedBy/openedAt`, cierre con `countedCashAmount`/`expectedCashAmount`/`difference` (arqueo), `status (OPEN|CLOSED)`. **Invariante:** una sola caja `OPEN` por tenant, garantizada en BD con índice único parcial `one_open_cash_session (tenant_id) WHERE status='OPEN'`.
- **Payment** — cobro: `cashSessionId`, `clientId?`, `membershipId?`, `amount`, `method (CASH|YAPE|PLIN)`, `status (COMPLETED|VOIDED)`, `collectedById` ("quién cobró"), `receiptNumber` (correlativo interno por tenant, `@@unique([tenantId, receiptNumber])`), campos de anulación (`voidedById/voidedAt/voidReason`). El recibo es **no tributario**; la boleta electrónica SUNAT sigue en **Fase 4**.
- **CashExpense** — egreso: salida real de efectivo (`amount`, `reason`, `createdBy`), independiente de la anulación.
- **Attendance** — asistencia/check-in: `clientId`, `membershipId?`, `checkedInAt` (con hora, para horas pico), `method (MANUAL|QR)`, `result (ALLOWED|GRACE|DENIED)`, `derivedState` (snapshot del estado de la membresía al ingresar).

**Cobro atómico (decisión):** `PaymentsService.collect` ejecuta asignar/renovar membresía + crear `Payment` + reservar `receiptNumber` + auditoría en **una sola transacción** (`withTenant`), exigiendo caja `OPEN`. El `receiptNumber` se **reserva de forma atómica** incrementando un contador por tenant (`TenantSettings.receiptNextNumber`) dentro de la misma transacción (lock de fila), compartido por el cobro de membresías y la venta de productos (§12): elimina la carrera del antiguo `MAX(receiptNumber)+1` entre cajas concurrentes y, al vivir en la transacción, un rollback lo revierte sin dejar huecos. `MembershipsService` expone variantes `assignTx`/`renewTx` que reciben la transacción. La activación y la renovación **solo** se exponen a la SPA vía el cobro atómico: `memberships.assign`/`renew` no son procedimientos tRPC (se conservan como métodos internos del servicio, usados por el cobro y los tests). Así nunca queda una membresía activa sin su pago ni un pago huérfano, y no existe una vía de API que lo eluda.

**Anulación (void) ≠ egreso:** anular un pago mal registrado es una corrección auditada (`COMPLETED → VOIDED`) que **no** devuelve dinero ni genera egreso; el pago deja de contar en el arqueo (solo suman los `COMPLETED`). El egreso es una salida de efectivo real e independiente. Ambas acciones son de owner/admin.

**Arqueo:** `expectedCash = openingAmount + Σ(cobros CASH COMPLETED) − Σ(egresos)`; al cerrar, `difference = countedCash − expectedCash` (faltante/sobrante). Los totales digitales (Yape/Plin) se reportan aparte. Lógica pura y testeada en `cash-arqueo.ts`.

**Acceso y asistencia:** el check-in acepta `accessCode` (lector QR tipo teclado o tecleo manual) o búsqueda por nombre/documento; `validateAccess` deriva `ALLOWED/GRACE/DENIED` del estado de la membresía (gracia → recepción decide). Las estadísticas (horas pico, frecuencia por día) agregan asistencias por hora/día en zona de Lima y se grafican con Recharts. El riesgo de abandono se calcula sin job (umbral `ABANDONMENT_RISK_DAYS = 7` en `@crm-gym/shared`); el job diario llega en Fase 3.

### Refinamientos post-Fase 2 (sincronización de fechas y pagos)

Migración `20261220000000_phase2_date_membership_refinements` (hand-written) + cambios transversales para dejar el flujo fecha/membresía/pago coherente end-to-end:

- **Vigencia por unidad.** El plan deja de guardar `durationDays` y pasa a `durationUnit (DAY|MONTH)` + `durationValue`. `computeEndDate` (en `membership-rules.ts`) calcula el vencimiento **inclusive**: `MONTH` = `addMonths(start, n) − 1 día` (mes calendario: 1/12 → 31/12; absorbe 28/29/30/31 por anclarse a meses); `DAY` = `start + (n − 1)` (el pase diario es `DAY/1`). Migración de planes existentes: 30→MONTH/1, 90→MONTH/3, 180→MONTH/6, 365→MONTH/12, 1→DAY/1, resto `DAY/n`.
- **Fechas de solo-fecha sin desfase.** Las columnas `@db.Date` (`birthDate`, vigencia de membresía, períodos de pago) se exponen en las _views_ como **string `YYYY-MM-DD`** (`toYmd`/`toYmdOrNull`), no como `Date`. El frontend (`formatDate`) formatea ese string tal cual (sin conversión de zona) y usa un formateador de **día de Lima** solo para timestamps (creado, pagos, asistencias). Elimina el desfase de 1 día al formatear medianoche-UTC en zona Lima.
- **Estado derivado unificado + gating.** "Actual" y "Historial" usan el mismo estado derivado (`deriveMembershipState`), no el `status` almacenado (no hay job hasta Fase 3). Congelar expone un flag `canFreeze` desde el backend (regla `MIN_DAYS_TO_FREEZE = 7`: solo `ACTIVE` con ≥7 días restantes); el servicio `freeze` valida con `canFreeze`, no solo con `status`.
- **Cobro sin backdating y renovación encadenada.** El inicio de una asignación es siempre hoy (Lima); se eliminó el `startDate` del contrato de cobro. La renovación encadena tras el vencimiento si aún está vigente (`endActual + 1`), o arranca hoy si venció (`computeRenewal`).
- **"Pago seguro".** El cobro añade **idempotencia** (`idempotencyKey` UUID del front, único por tenant `@@unique([tenantId, idempotencyKey])`; un segundo cobro con la misma clave devuelve el mismo pago sin duplicar) y un **paso de confirmación/resumen** en la UI antes de registrar. La **anulación (void)** pasa a ser **simétrica** al cobro atómico: en la misma transacción revierte la membresía que activó — ASSIGN → `CANCELLED`; RENEW → restaura el período previo desde un **snapshot** (`prev_membership` JSON) guardado al renovar; se bloquea si existe un cobro posterior sobre la misma membresía (la renovación es en sitio).
- **Historial de membresías = períodos desde pagos.** La membresía sigue siendo una fila por cliente (renovación en sitio); cada `Payment` guarda el período que pagó (`period_start`/`period_end` `@db.Date` + `plan_id`) y el historial de la ficha se arma desde los cobros `COMPLETED`, por lo que membresía y pagos quedan sincronizados por diseño.
- **Código corto de cliente.** `Client.code` (`C-0001`, correlativo por tenant, `@@unique([tenantId, code])`) es el identificador legible de la URL/ficha (`/clients/C-0001`, resuelto por `clients.getByCode`); la API interna sigue usando el `id` (uuid). El documento (tipo + número) es **inmutable** tras la creación.

### Refinamientos post-Fase 2 (II): congelamiento reconciliado e i18n de validaciones

Migración `20261224000000_phase2_freeze_resume_reconcile` (hand-written, aditiva) + cambios en la lógica de membresías y en los contratos compartidos:

- **Modelo unificado de tiempo (freeze/reanudar/renovar).** `endDate` es el último día pagado válido. Congelar **pre-extiende** `endDate` por los días solicitados (`applyFreeze`) y fija `frozenUntil`. **Toda** salida de la pausa (reanudar manual, renovar o el futuro job diario) **reconcilia** con una única función pura `reconcileResume(endDate, frozenDaysUsed, requestedDays, freezeStart, now)`: cuenta solo los días realmente pausados (`now − freezeStart`, acotado a `[0, requestedDays]`) y **devuelve** los no usados, tanto al vencimiento como al presupuesto `frozenDaysUsed` del período. Reanudar el mismo día ⇒ 0 usados ⇒ el vencimiento vuelve al original; tras consumir todos los días ⇒ sin cambios. Desarrollada **test-first** (`membership-rules.spec.ts`).
- **Persistencia de la pausa.** `MembershipFreeze` gana `start_date` (día de inicio de la pausa), `resumed_at` y `effective_days` (al salir de la pausa), para reconciliar y dejar el historial fiel. `resume` y `renewTx` leen el congelamiento abierto (`resumed_at IS NULL`), reconcilian y cierran el registro **en la misma transacción** (`withTenant`). Renovar una membresía congelada reconcilia primero y el nuevo período (`computeRenewal`) encadena desde el vencimiento reconciliado; `renewTx` reinicia `frozenDaysUsed=0` y limpia `frozenUntil`.
- **i18n de validaciones (Zod v4).** `packages/shared` fija el locale español global (`z.config(es())` en `index.ts`), de modo que todo mensaje por defecto (tipos, `NaN`, `uuid`, etc.) sale en español en back y front; los mensajes específicos de cada schema conservan precedencia. Helper `numericField` (en `internal/zod.ts`) normaliza los inputs numéricos de formulario (`'' | null | NaN → undefined`) antes de validar: un numérico opcional vacío (p. ej. el porcentaje de descuento) ya no queda en `NaN` que bloquee el envío, y uno requerido muestra su mensaje en español. Se aplica a descuento, días de congelamiento, precio/duración de plan y montos de caja/egreso.

### Modelos de dominio — Fase 3 (Communication)

Migraciones `20261225000000_phase3_communication` (schema) + `20261225000100_phase3_rls` (su par RLS: `ENABLE`+`FORCE` + policy `tenant_isolation` fail-closed + `GRANT`s a `app_user`, idéntico patrón que `20261213011200_phase2_rls`). Enums nuevos: `MessageType (WELCOME|PAYMENT_CONFIRMATION|EXPIRATION_REMINDER)`, `MessageChannel (WHATSAPP|WA_ME)`, `MessageStatus (PENDING|SENT|FAILED|SKIPPED)`. Modelos nuevos (tenant-scoped, RLS):

- **TenantSettings** — configuración de mensajería por negocio, **1:1 con Tenant** (`tenantId @unique`, RLS): `whatsappEnabled`, `whatsappPhoneNumberId?`, `whatsappAccessToken?`, `reminderEnabled`, `reminderOffsetsDays Int[]` (por defecto `[7, 1]`), `welcomeEnabled`, `paymentConfirmationEnabled`. Es la fuente de la config de WhatsApp por tenant (§11) y el punto de extensión para la activación de módulos de Fase 4. El `access_token` se guarda **cifrado at-rest** (AES-256-GCM con la clave `ENCRYPTION_KEY`; ver §11) y **nunca** sale por la API: la _view_ solo expone `whatsappConfigured: boolean`, y la auditoría de `updateSettings` excluye el token.
- **CommunicationMessage** — **outbox + bitácora** de mensajes: `type`, `channel`, `status`, `clientId?`, `membershipId?`, `toPhone?`, `templateName?`, `payload Json`, `periodEnd? @db.Date`, `reminderOffset Int?`, `providerMessageId?`, `error?`, `sentAt?`, `createdAt`. Índice único parcial para **dedup de recordatorios** `comm_reminder_dedup (tenant_id, membership_id, type, period_end, reminder_offset)`: el job 8 AM inserta-o-ignora, así nunca reenvía el mismo offset del mismo período. Índices de consulta: `(tenantId, createdAt)`, `(tenantId, type, status)`, `(tenantId, clientId)`.

El enum `MembershipStatus.EXPIRED` ya existía y era solo derivado en lectura; en Fase 3 el job diario 6 AM lo **escribe** (ver §10).

### Modelos de dominio — Fase 4 (Inventory/Billing)

Migraciones `20261226172402_phase4_inventory_billing` (schema) + `20261226172502_phase4_rls` (su par RLS: `ENABLE`+`FORCE` + policy `tenant_isolation` fail-closed + `GRANT`s a `app_user` para las tablas nuevas, mismo patrón que las fases previas). Enums nuevos: `PaymentKind (MEMBERSHIP|PRODUCT)` e `InvoiceStatus (PENDING|ISSUED|FAILED|VOIDED)`. Modelos nuevos (tenant-scoped, RLS):

- **Product** — catálogo: `name`, `price Decimal(10,2)`, `stock Int`, `lowStockThreshold Int @default(0)`, `isActive`. `@@unique([tenantId, name])`, índices `(tenantId)`, `(tenantId, isActive)`. Eliminar = **desactivar** (soft-delete): un producto con ventas se preserva (`ProductSaleItem.product` con `onDelete: Restrict`).
- **ProductSale** — contenedor de la venta, **1:1 con el `Payment`** que la cobra (`paymentId @unique`); el dinero/arqueo/recibo/anulación los lleva el `Payment` (reutiliza toda la caja de Fase 2). Relación `items`.
- **ProductSaleItem** — línea de venta con **snapshot**: `productId`, `productName`, `quantity`, `unitPrice Decimal(10,2)`, `lineTotal Decimal(10,2)`. Índice `(tenantId, productId)` para "más vendidos".
- **Invoice** — boleta electrónica (**outbox + bitácora**), **1:1 con `Payment`** (`paymentId @unique`): `status InvoiceStatus`, `series?`, `number?` (`@@unique([tenantId, series, number])` → correlativo sin duplicados), `clientDocumentType?`/`clientDocument?`/`clientName?` (snapshot del receptor), `total Decimal(10,2)`, `providerInvoiceId?`, `cdr Json?`, `error?`, `issuedAt?`. Índices `(tenantId, status)`, `(tenantId, createdAt)`.

Cambios a modelos existentes: **Payment** gana `kind PaymentKind @default(MEMBERSHIP)` (discrimina membresía vs. venta sin joins, para el split de ingresos de §13) y las relaciones inversas `productSale`/`invoice`. **TenantSettings** se extiende con los flags de módulo (`inventoryEnabled`, `billingEnabled`, por defecto `false`) y la config de facturación (`billingRuc?`, `billingLegalName?`, `billingSeries? @default("B001")`, `billingNextNumber Int @default(1)` contador del correlativo de la boleta SUNAT, `receiptNextNumber Int @default(1)` contador del correlativo del **recibo interno** por tenant (§4), `billingOseBaseUrl?`, `billingOseToken?`). El `billingOseToken` se guarda **cifrado at-rest** (mismo `SecretCipherService` que WhatsApp) y **nunca** sale por la API (la _view_ solo expone `oseConfigured: boolean`).

#### Refinamientos de cierre — Fase 4 (concurrencia, resiliencia y gating)

Auditoría línea a línea del cierre de fase. Decisiones (sin migraciones nuevas salvo que se indique):

- **Emisión de boleta fuera de transacción (resiliencia de caja).** `BillingService.issue` ya **no** mantiene abierta la transacción durante la llamada al OSE (hasta 15 s): antes retenía el lock de la fila `tenant_settings` que la caja usa para reservar recibos, bloqueando cada cobro/venta del negocio. Ahora el correlativo SUNAT se **reserva y persiste en la boleta** (`series`/`number`) en una transacción corta mientras sigue `PENDING`; el OSE se llama **fuera** de toda transacción (idempotente por `paymentId`); y el paso a `ISSUED` se finaliza en otra transacción corta con **compare-and-set** (solo si sigue `PENDING`/`FAILED`). Un reintento reusa **el mismo número** ya enviado (sin huecos ni descuadres con SUNAT).
- **Anulación idempotente (compare-and-set).** `sales.void` y `payments.void` anulan el `Payment` con `updateMany({ where: { id, tenantId, status: 'COMPLETED' } })` y solo restauran stock / revierten la membresía si `count === 1`. Una doble anulación concurrente ya no restaura stock dos veces. En la misma transacción, la boleta pasa a `VOIDED` con un `updateMany` que **excluye `ISSUED`**: una boleta ya emitida ante SUNAT **bloquea** la anulación (su baja se gestiona con nota de crédito, Fase 5), cerrando la carrera void-vs-worker.
- **Fecha de emisión en zona Lima.** `issueDate` de la boleta se calcula con `limaToday()` (no UTC): una venta de la noche no se fecha al día siguiente.
- **Gating por módulo: lecturas sí, correcciones siempre.** Las **lecturas/listados** de Inventario/Facturación (`products.list`, `sales.byClient`, `listInvoices`) exigen el módulo activo (`requireEnabled`, defensa en profundidad: la API no devuelve datos aunque el RBAC del rol lo permita). La **config** (`config.*`), la **reemisión** de una boleta fallida (`retry`) y la **anulación** (`void`) quedan **sin gate** a propósito: corregir datos históricos debe ser posible aunque el módulo se haya desactivado.
- **Reuso de nombre de producto por reactivación (sin migración).** Dar de alta un producto cuyo nombre coincide con uno soft-deleted **reactiva** la fila existente (actualiza precio/stock/umbral, `isActive=true`) dentro de la transacción, preservando su historial de ventas. Se mantiene **una sola fila por nombre**, por lo que `@@unique([tenantId, name])` sigue siendo correcto y no hace falta índice único parcial.
- **Ajuste de stock atómico.** `adjustStock` modo `ADD` usa `{ stock: { increment } }` con guard `stock >= …` en el `where` (sin read-modify-write): elimina el _lost update_ entre ajustes concurrentes. `products.update` ya **no** escribe `stock` (se cambia solo por `adjustStock`, que deja auditoría del delta).
- **Gate de cobertura por archivo (CI).** El job `unit` corre `test:cov` con umbrales **por archivo** sobre la lógica pura (reglas de membresía, formato de boleta, plantillas, cifrado, resiliencia del outbox). La lógica de servicios se cubre por **integración** contra Postgres real, por lo que un umbral **global** sobre la suite unitaria no reflejaría la cobertura real.

---

## 3. Multi-tenancy — Row-level security (RLS)

Una sola base de datos, un solo schema. Cada tabla tiene una columna `tenant_id`. PostgreSQL RLS policies filtran los datos automáticamente a nivel de BD.

**Por qué se eligió:** aislamiento lógico garantizado por la BD, no solo por el código. Si un query omite el filtro, RLS lo aplica igual.
**Ventaja:** eficiente en recursos (un solo pool de conexiones); migraciones triviales.
**Desventaja:** aislamiento lógico, no físico. Respaldos individuales por tenant requieren extracción por `tenant_id`.

### Implementation pattern

- JWT incluye `tenantId`. El contexto tRPC lo extrae en cada request y lo deja en un `AsyncLocalStorage`.
- **Prisma Client Extension (operaciones sueltas):** cada operación de modelo corre en una **transacción interactiva** que fija `set_config('app.current_tenant', $tenantId, true)` y re-despacha la query sobre esa misma conexión (el GUC LOCAL aplica solo a esa transacción; la conexión del pool queda limpia tras el COMMIT). El cliente runtime se conecta con el rol `app_user` (no-owner, sujeto a RLS).
- **Unit of Work (`PrismaService.withTenant`):** para mutaciones que deben commitear junto a otras escrituras (p. ej. su registro de auditoría), abre una transacción interactiva, fija el GUC una vez y ejecuta todas las escrituras sobre el mismo `tx` (atómicas, bajo RLS).
- PostgreSQL RLS policies en cada tabla con scope de tenant (`ENABLE`+`FORCE`): `USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)` (+ `WITH CHECK` en escrituras). El `NULLIF` hace que la ausencia de contexto falle-cerrado (0 filas) en vez de error de cast.

---

## 4. Backend — NestJS (TypeScript)

Framework opinionado con arquitectura modular nativa. Módulos, guards, interceptors y dependency injection resuelven multi-tenancy y auth de forma transversal.

**Por qué se eligió:** su sistema de módulos calza directamente con el monolito modular. Un solo lenguaje para backend y frontend.
**Ventaja:** ecosistema enorme para integraciones; excelente soporte de herramientas de IA.
**Desventaja:** rendimiento inferior a Java/C# en operaciones CPU-intensivas (no es cuello de botella para ~200 clientes por gym).

---

## 5. Database — PostgreSQL

Base de datos relacional con el mejor soporte de RLS del mercado.

**Por qué se eligió:** RLS nativo y maduro; excelente soporte de JSONB, arrays y enums; extensiones útiles (pgcrypto).
**Ventaja:** comunidad enorme; disponible en todos los proveedores cloud.
**Desventaja:** configuración inicial más compleja que MySQL (irrelevante con Railway managed).

---

## 6. ORM — Prisma

Schema declarativo como fuente de verdad. Genera tipos TypeScript perfectos y migraciones predecibles.

**Por qué se eligió:** schema Prisma define modelos, genera tipos TS y migraciones. Client Extensions permiten inyectar RLS limpiamente.
**Ventaja:** autocompletado total, errores en compile-time, migraciones robustas.
**Desventaja:** agrega una capa de abstracción; queries SQL crudos menos ergonómicos que alternativas SQL-first.

### Generador y driver adapter (Fase 0)

En un monorepo ESM puro se adopta el nuevo generador **`prisma-client`** (ESM-first) con `output` explícito a `apps/api/src/generated/prisma` (código generado, ignorado en git y regenerado en cada build/CI). Este generador no usa el engine binario por defecto: requiere un **driver adapter**, por lo que el cliente se instancia con `@prisma/adapter-pg` sobre un `Pool` de `pg`.

El adapter **no cambia las semánticas de RLS**: la extensión de RLS sigue abriendo una transacción interactiva por operación y fijando el GUC LOCAL (`set_config('app.current_tenant', …, true)`), de modo que la conexión del pool vuelve limpia tras el COMMIT y el aislamiento por tenant se mantiene fail-closed (ver §3). El rol de conexión sigue siendo `app_user` (no-owner) en runtime y owner en migración/seed.

### Configuración de Prisma y carga de entorno

La configuración de Prisma vive en `apps/api/prisma.config.ts` (`@prisma/config`, el camino por defecto en Prisma 7; `package.json#prisma` queda deprecado). Allí se declara el `schema` y el comando de `seed`. Además, el archivo **carga explícitamente el `.env` del monorepo** (`process.loadEnvFile` sobre la raíz, protegido por existencia): la CLI de Prisma corre con `cwd = apps/api` y no sube al root a buscarlo, mientras que el runtime NestJS sí lo hace vía `ConfigModule`. El guard por existencia hace que en Docker (donde las variables las inyecta `docker-compose` y no hay `.env`) sea un no-op. Esto permite correr `pnpm db:migrate` / `pnpm db:seed` desde el host sin fijar variables a mano.

**Desarrollo local — modo híbrido (opcional):** además del stack completo en `docker-compose`, el entorno admite un modo híbrido en el que **solo Postgres** corre en Docker (`docker compose up -d postgres`) y la API y el Web se ejecutan en el host con `pnpm dev`. Útil cuando el `pnpm install` del build de las imágenes es poco fiable por la red; las URLs de `.env` (`localhost:5432`) sirven para ambos modos.

---

## 7. API — tRPC

RPC con tipado end-to-end entre NestJS y React sin generación de código.

**Por qué se eligió:** type-safety total — defines el procedimiento en el backend y el frontend tiene autocompletado instantáneo.
**Ventaja:** elimina errores de sincronización de tipos; excelente DX para un solo developer.
**Desventaja:** acoplado a TypeScript en ambos extremos; no genera Swagger. Si se necesita API pública en el futuro, se agrega una capa REST específica.

**Unificación en tRPC (Fase 0):** la API que consume la SPA es **100% tRPC** — login/refresh/logout incluidos, como mutaciones que setean/limpian cookies httpOnly vía `ctx.res` (el adapter Express de tRPC v11 expone `res` en `createContext`). Las **únicas superficies no-tRPC** no son API de la aplicación: la sonda de salud (`@nestjs/terminus`, `/health/live` y `/health/ready`, concern de orquestación) y los webhooks entrantes de terceros (WhatsApp/Meta en Fase 3, OSE en Fase 4), cuyo contrato HTTP y autenticación por firma los dicta el tercero. No se mezcla REST con tRPC para la lógica de la aplicación (evita deuda técnica).

---

## 8. Frontend — React + Vite (SPA)

React puro con Vite como bundler. Sin framework encima (no SSR).

**Por qué se eligió:** el CRM es una app autenticada — no necesita SEO ni SSR. Vite ofrece HMR instantáneo.
**Ventaja:** setup simple; acceso al ecosistema completo de componentes React.
**Desventaja:** sin SSR out-of-the-box (irrelevante para este caso).

### Key libraries

| Library               | Purpose                                              |
| --------------------- | ---------------------------------------------------- |
| shadcn/ui + Radix     | Component library (accessible, customizable)         |
| TanStack Table        | Data tables (clients, payments, attendance)          |
| TanStack Router       | Client-side routing                                  |
| Recharts              | Gráficos (asistencia en Fase 2; dashboard en Fase 3) |
| React Hook Form + Zod | Form management with validation                      |
| @trpc/react-query     | tRPC client with React Query caching                 |
| Radix UI + sonner     | Primitivas accesibles (dialog, select, …) y toasts   |
| qrcode.react          | Render del QR del código de acceso del cliente       |

> Las primitivas `shadcn/ui` se mantienen **a mano** en `apps/web/src/components/ui/` (no hay CLI en el monorepo). `TanStack Table` se usa vía un wrapper `DataTable` propio (headless → render accesible controlado). `@tanstack/react-table` fijado a **v8** (la v9 es alpha con API distinta).

### Design system (Fase 1)

Paleta de marca basada en **TailAdmin** (referencia elegida para el proyecto): primario azul, superficies **navy** en modo oscuro + variante clara, y colores semánticos (`success`/`warning`/`danger`/`info`). Patrón **Tailwind v4 CSS-first** (sin archivo de config): tokens crudos en `:root`/`.dark` dentro de `apps/web/src/styles.css`, mapeados a utilidades con `@theme inline` → `--color-*`. Así **todas las pantallas comparten un único sistema visual** en lugar de estilos ad-hoc por pantalla.

- **Modo claro/oscuro:** clase `.dark` en `<html>`, estado en `ThemeProvider` (contexto separado del de sesión para acotar re-renders), persistido en `localStorage` y aplicado antes del primer render (sin parpadeo).
- **Tipografía:** Inter Variable (`@fontsource-variable/inter`).
- **Layout:** sidebar navy + header (estilo TailAdmin), navegación gateada por rol vía `can()`, responsive (drawer en móvil).
- **Feedback:** toasts (`sonner`) en las mutaciones; estados de carga con `Skeleton`; accesibilidad con primitivas Radix (focus-trap, roles ARIA) y tablas semánticas (`caption`, `th scope`).

---

## 9. Authentication — `@nestjs/jwt` (sin Passport)

Auth propio con `@nestjs/jwt` (firma/verificación de JWT) y `bcrypt` (hash de contraseñas). **Sin Passport:** en un diseño tRPC-first, las estrategias y guards HTTP de Passport no tienen consumidor, así que se elimina del stack. La autenticación y la autorización se aplican con **procedimientos base reutilizables de tRPC** (ver §17).

**Por qué se eligió:** control total sobre el token sin acoplar la lógica al transporte. El JWT lleva `userId`, `tenantId` y `role`; el contexto tRPC lo verifica y fija el contexto de tenant (RLS) en cada request.
**Ventaja:** sin dependencias muertas; una sola fuente de verdad (`TokenService`) reutilizable por jobs/CLI/webhooks en fases futuras.
**Desventaja:** implementar login, refresh y revocación manualmente. MFA (TOTP) como mejora futura.

### Tokens y sesión

- **Access token** de vida corta (~15 min) y **refresh token** de vida larga con **rotación + revocación** (hash del refresh guardado en la tabla `RefreshToken`).
- Ambos viajan en **cookies httpOnly** (nunca en JS): el adapter Express de tRPC v11 expone `ctx.res`, así que `auth.login`/`refresh`/`logout` setean y limpian las cookies. `SameSite=Lax`; `Secure` en producción (HTTPS).
- **Rotación con detección de reuso:** cada `refresh` revoca el token presentado y emite uno nuevo. Si llega un refresh **ya revocado** o con hash que no coincide (señal de robo/replay), se **revoca toda la familia de sesión** del usuario y se audita `auth.refresh_reuse_detected`. `login`, `refresh`, `logout` y la detección de reuso se auditan dentro de la misma transacción `withTenant`.
- **Auto-refresh transparente en el front:** un `TRPCLink` personalizado detecta `UNAUTHORIZED` en operaciones que no son `auth.*`, llama a `auth.refresh` una sola vez (deduplicado con una promesa compartida) y reintenta la operación original; si el refresh falla, purga el cache de sesión y redirige a `/login`. El entregable de sesión queda funcional end-to-end (la sesión no muere en silencio al expirar el access).
- **Revocación de sesión en eventos sensibles:** al **resetear la contraseña** o **desactivar** a un usuario se revocan todos sus refresh tokens vivos, en la misma transacción que la operación (una contraseña robada no sobrevive al reset; un usuario desactivado pierde la sesión de inmediato, además de que `refresh` ya valida `isActive`).
- **Trade-off (documentado):** el access token no se revoca en logout — es el modelo estándar de JWT stateless, mitigado con TTL corto (≤ 15 min). Una denylist de access tokens es hardening de fase posterior (Fase 5/6).

### Token structure

```json
{
  "sub": "user-uuid",
  "tenantId": "tenant-uuid",
  "role": "OWNER | ADMIN | RECEPTIONIST",
  "iat": 1234567890,
  "exp": 1234567890
}
```

> El valor de `role` es el del enum `UserRole` de Prisma, en **MAYÚSCULAS** (`OWNER`, `ADMIN`, `RECEPTIONIST`). Las etiquetas legibles (Dueño, Administrador, Recepción) se derivan en `@crm-gym/shared` (`ROLE_LABELS`).

### Roles (fixed in MVP)

| Role         | Permissions                                         |
| ------------ | --------------------------------------------------- |
| Owner        | Acceso total, configuración, correcciones auditadas |
| Admin        | Igual que owner excepto configuración del tenant    |
| Receptionist | Control de acceso, cobros, consulta de clientes     |

> **Anti-escalación (Fase 1):** solo un OWNER puede crear, promover o gestionar (editar, resetear contraseña, desactivar, eliminar) cuentas con rol OWNER, y ningún usuario puede cambiar su propio rol. Se valida en el backend (el frontend además oculta la opción OWNER y las acciones sobre dueños para no-dueños).

---

## 10. Job queue — pg-boss (PostgreSQL)

Cola de trabajos que usa PostgreSQL como backend. Sin Redis.

**Por qué se eligió:** jobs dentro de la misma transacción Prisma (atomicidad); cero infraestructura adicional; soporta cron, retries y dead-letter queues.
**Ventaja:** un servicio menos que administrar; los backups de BD incluyen el estado de la cola.
**Desventaja:** mantenido por una sola persona; agrega carga a PostgreSQL (negligible a esta escala).

**Implementación (Fase 3).** pg-boss corre **in-process** dentro del contenedor API (monolito modular; sin servicio extra) a través de `PgBossService` (`OnModuleInit`/`OnModuleDestroy`) en un `JobsModule` `@Global`. Se conecta con **`DATABASE_MIGRATION_URL`** (rol owner, BYPASSRLS) porque crea su propio schema `pgboss` y opera **cross-tenant**; cada handler fija el negocio con `runWithTenant(tenantId, …)` y recorre los tenants vía la tabla registro `Tenant` (sin RLS). Un guard **`JOBS_ENABLED`** (env; `false` en test/CI) evita arrancar pg-boss en los tests, que invocan los handlers directamente. **Caveat multi-réplica:** el cron in-process se dispararía en cada réplica al escalar; con 1 instancia (Fase 3) es correcto, y el lock/single-scheduler queda para Fase 5.

### Scheduled jobs

| Job                      | Queue / cron (TZ Lima)                  | Description                                                                    |
| ------------------------ | --------------------------------------- | ------------------------------------------------------------------------------ |
| Membership normalization | `membership-expiration` · `0 6 * * *`   | Marca `EXPIRED` pasada la gracia y **reanuda** congelamientos vencidos         |
| Expiration reminders     | `expiration-reminders` · `0 8 * * *`    | Encola recordatorios para las membresías que caen en un offset hoy (dedup)     |
| WhatsApp send (worker)   | `whatsapp-send` (work queue)            | Consume el outbox y entrega vía el provider; retries nativos de pg-boss        |
| Outbox sweep             | `whatsapp-outbox-sweep` · `*/5 * * * *` | Reencola `PENDING` atascados (fallo de publicación tras el commit)             |
| Invoice issue (worker)   | `invoice-issue` (work queue)            | Emite la boleta del outbox vía `InvoiceProvider`; retries con backoff (Fase 4) |
| Invoice outbox sweep     | `invoice-outbox-sweep` · `*/5 * * * *`  | Reencola boletas `PENDING` atascadas tras el commit (Fase 4)                   |
| Database backup          | Diario 00:00 AM (Lima)                  | pg_dump a Cloudflare R2 (Fase 5)                                               |

---

## 11. WhatsApp integration — Meta Cloud API

Conexión directa a la API oficial de WhatsApp de Meta, sin BSP intermediario.

**Por qué se eligió:** sin costo de intermediario; solo se paga por conversación (~$0.03-0.05/conversación de utilidad en Perú, referencial).
**Ventaja:** control total sobre templates y webhooks; sin límite artificial.
**Desventaja:** configuración inicial manual (Business App, verificación, templates).

### Message templates

| Template             | Trigger                                   | Category |
| -------------------- | ----------------------------------------- | -------- |
| Welcome              | Registro de nuevo cliente                 | Utility  |
| Payment confirmation | Pago registrado                           | Utility  |
| Expiration reminder  | Membresía por vencer (días configurables) | Utility  |

### Implementation pattern (Fase 3)

- **Config por tenant en `TenantSettings`** (§2): `phone_number_id`, `access_token` y los flags por tipo de mensaje. El token nunca sale por la API y se guarda **cifrado at-rest**: `SecretCipherService` (sobre el módulo puro `secret-cipher`, AES-256-GCM, clave `ENCRYPTION_KEY` en base64 de 32 bytes) lo cifra al guardar y lo descifra **solo en el punto de envío**. Habilitar WhatsApp o guardar un token exige la clave configurada (si falta, `updateSettings` responde `PRECONDITION_FAILED` con un mensaje claro). Formato `enc:v1:<iv>:<tag>:<ct>`; un valor sin ese prefijo se trata como texto en claro heredado (compatibilidad, sin credenciales reales aún). La clave es opcional en runtime (sin WhatsApp no se necesita) y vive solo en entorno (nunca en BD ni en código).
- **Interface `WhatsAppProvider`** con dos implementaciones inyectadas por DI: `MetaWhatsAppProvider` (`fetch` a la Graph API, base `WHATSAPP_API_BASE_URL`) y `LogWhatsAppProvider` (no-op que registra en log). La selección es por tenant: si `whatsappEnabled` y hay credenciales → Meta; si no → Log. Así **toda la fase corre en local sin credenciales reales** (el alta de la cuenta WhatsApp Business, su verificación y las plantillas aprobadas son Fase 5); los tests mockean el provider.
- **Patrón outbox (desacople del envío).** `enqueueWelcome`/`enqueuePaymentConfirmation` insertan un `CommunicationMessage` PENDING **en la misma transacción** del alta/cobro (`withTenant`) y publican el job de envío **tras el commit**; el barredor `whatsapp-outbox-sweep` cubre un fallo de publicación. Un fallo de Meta nunca hace fallar la caja ni el registro de clientes. El worker `whatsapp-send` resuelve plantilla + provider y actualiza el estado (`SENT`/`FAILED` con reintento, o `SKIPPED` si el cliente no tiene teléfono o el canal está deshabilitado).
- **Cadencia de recordatorios — offsets `[7, 1]` + manual.** Los recordatorios de vencimiento se envían en offsets de día configurables por negocio (`reminderOffsetsDays`, por defecto 7 y 1 días antes; tope efectivo de 2 envíos por ciclo), deduplicados por período (`comm_reminder_dedup`). No hay acoso automático post-vencimiento: el socio pasa a la lista de morosos para seguimiento **manual por `wa.me`**. Se descartó el envío diario (hostiga al socio, consume cuota y degrada la calidad del número ante Meta). La lista de contacto (por vencer / morosos / riesgo de abandono) reutiliza `AccessService.followUp` y arma enlaces `wa.me` con el mensaje prellenado; el panel de seguimiento agrega conteos por tipo/estado.

---

## 12. SUNAT integration — OSE vía API REST

Integración con operador OSE para boleta electrónica. Módulo activable por gym.

**Por qué se eligió:** el OSE resuelve toda la complejidad de SUNAT (firma digital, envío, CDR). Solo se envía un JSON.
**Ventaja:** costo predecible (~S/20-70/gym/mes, referencial); el gym no necesita certificado digital.
**Desventaja:** dependencia del proveedor OSE.

### Implementation pattern

- Interface abstracta `InvoiceProvider` (`emitBoleta()`), con dos implementaciones inyectadas por DI (mismo patrón que `WhatsAppProvider`, §11): `OseInvoiceProvider` (llamada REST real al OSE, con `AbortController` + timeout y header `Idempotency-Key`; se finaliza en **Fase 5**) y `LogInvoiceProvider` (mock local que simula la aceptación con CDR ficticio, sin red). `BillingService` elige según la config del tenant (`billingOseToken` presente → OSE; si no → log). **En Fase 4 todo corre en modo log** (sin credenciales reales).
- **Construcción pura del payload SUNAT** (`boleta-format.ts`, test-first): emisor (RUC, razón social), serie-número, receptor (documento), ítems y totales con IGV. Verifica el "formato SUNAT correcto" exigido por el plan.
- Cada tenant que activa facturación almacena su config del OSE en `TenantSettings` (§2): RUC, razón social, serie, URL base y **token cifrado at-rest** (`OSE_API_BASE_URL` es el default de entorno cuando el tenant no fija uno). El token nunca sale por la API.

**Patrón OUTBOX + resiliencia (requisito: el OSE nunca afecta al negocio).** La boleta está **desacoplada** del cobro/venta:

- **Encolado en la misma transacción.** Al cobrar/vender se crea un `Invoice` `PENDING` dentro de la **misma transacción** del pago (si la facturación está activa y el cliente tiene documento; si no, **recibo interno** y listo). El job de emisión se publica **tras el commit**: un OSE caído/lento no bloquea la caja ni el stock.
- **Reintentos con backoff.** El worker `invoice-issue` usa los reintentos nativos de pg-boss: 5 intentos con **retardo exponencial** (10→20→40→80→160 s). Agotados, el `Invoice` queda `FAILED` con el `error` capturado (visible y **reencolable** a mano desde la UI, `billing.invoices.retry`).
- **Idempotencia anti-doble-emisión.** `issue()` no hace nada si la boleta ya está `ISSUED`/`VOIDED`; se envía una **clave de idempotencia** derivada del `paymentId` al OSE y se guarda `providerInvoiceId`, de modo que un reintento tras un timeout no emita dos veces.
- **Integridad del correlativo SUNAT.** La **serie-número** se reserva de forma **atómica** (incremento de `billingNextNumber` por tenant) **al emitir con éxito**, dentro de la misma transacción que la llamada al OSE: si el OSE falla, la transacción revierte la reserva y pg-boss reintenta, **sin huecos ni duplicados**.
- **Barredor (sweeper).** El cron `invoice-outbox-sweep` (cada 5 min) reencola `Invoice` `PENDING` cuya publicación falló tras el commit (espejo del `whatsapp-outbox-sweep`).
- **Timeout + circuit-breaker.** La llamada al OSE usa `AbortController` con timeout (15 s) para no retener el worker. El circuit-breaker fino es hardening de **Fase 5**.
- **Activación consistente (regla única en el servidor).** Activar Facturación **exige un RUC configurado** en todas las vías: `billing.updateConfig` lo valida contra el RUC del formulario enviado (no contra el previo, para no quedar `billingEnabled=true` con `billingRuc=null`), `platform.modules.update` (el switch de módulos, que no envía RUC) lo valida contra el guardado, y el **alta del negocio** (`createTenantBaseData`, usada por el seed demo y el script de onboarding) lanza si se pide el módulo `billing` sin un RUC de 11 dígitos; el CLI `onboard.ts` lo verifica antes de tocar la BD. Sin RUC devuelven `PRECONDITION_FAILED` (servidor) o abortan el alta (seed/onboarding). Así nunca nace ni queda la facturación activa sin RUC (lo que haría fallar toda boleta). El front refuerza con UX: el toggle de Facturación en Configuración se deshabilita con una nota hasta guardar el RUC.
- **Anulación (simétrica venta ↔ membresía).** La venta de productos **se anula desde Caja** (vive en el turno como `Payment kind=PRODUCT`): la UI enruta "Anular" a `inventory.void` para las ventas y a `payments.void` para las membresías, con el mismo diálogo de motivo. La anulación de la venta **restaura el stock** atómicamente (owner/admin, caja abierta). Para la boleta, **ambos flujos se comportan igual**: anular un cobro (de venta o de membresía) cuya boleta sigue `PENDING`/`FAILED` la pasa a `VOIDED` dentro de la misma transacción (el worker ya no la emite); si la boleta ya fue `ISSUED`, la anulación se **bloquea** (`BAD_REQUEST`) porque la baja ante SUNAT exige nota de crédito/comunicación de baja (fase posterior) y no se debe dejar el estado interno↔SUNAT inconsistente. La anulación **no devuelve dinero** (regla de negocio); esto rige solo el documento tributario.

---

## 13. Report generation — ExcelJS + PDFKit

Dos librerías especializadas: ExcelJS para `.xlsx` y PDFKit para PDF.

**Por qué se eligió:** ligeras, sin dependencias externas (sin Chromium); generación en memoria (stream).
**Ventaja:** ExcelJS soporta formato, estilos y fórmulas; PDFKit ofrece control total del layout.
**Desventaja:** PDFKit requiere construir el layout manualmente.

### Reports

| Report        | Formats         | Key data                                          |
| ------------- | --------------- | ------------------------------------------------- |
| Revenue       | Excel, CSV, PDF | Ingresos por período, desglose por método de pago |
| Clients       | Excel, CSV, PDF | Activos, vencidos, nuevos registros               |
| Delinquency   | Excel, CSV, PDF | Por vencer y morosos (reutiliza `followUp`)       |
| Attendance    | Excel, CSV, PDF | Diaria/semanal/mensual, horas pico                |
| Retention     | Excel, CSV, PDF | Retención/abandono por período                    |
| Cash register | Excel, CSV, PDF | Apertura, ingresos, egresos, saldo de cierre      |
| Inventory     | Excel, CSV, PDF | Niveles de stock, ventas, alertas (Fase 4)        |

**Entrega vía tRPC (base64).** Para mantener "API 100% tRPC" (§7), la exportación es una **mutación** tRPC que genera el archivo en memoria (`Buffer`) y lo devuelve como **base64** + metadatos (nombre, mime); el front decodifica y dispara la descarga (`atob → Blob → ancla`). No se añade superficie REST. La lógica de agregación vive en `report-calcs.ts` (pura, test-first); el dashboard omite los KPIs financieros (ingresos, caja) cuando el rol no tiene `report:financial`. **Fase 4:** el KPI "ventas de productos del día" aparece cuando el módulo Inventory está activo (antes oculto); el reporte de **Ingresos** separa `byKind` (membresías vs. productos) usando `Payment.kind`, y el nuevo reporte **Inventory** (`report:read`) agrega niveles de stock con alerta de stock bajo y los productos más vendidos (la columna de ingresos por producto es financiera, `report:financial`).

**Rango de fechas en hora de Lima.** El filtro de rango (`reportRangeSchema`) recibe fechas-calendario `YYYY-MM-DD` (date-only); `ReportsService.resolveRange` las resuelve a instantes UTC que delimitan el **día calendario de Lima** (`limaDayStartUtc`/`limaDayEndUtc`, este último el último milisegundo del día, inclusive para `lte`). Sin rango, el default son los últimos 30 días de Lima. Así el reporte no depende de la zona del navegador y es coherente con el "hoy/este mes" del dashboard y con el resto del sistema. Los timestamps que se muestran en los exportes (p. ej. apertura/cierre de caja) se formatean también en Lima (`toLimaMinute`).

**Reporte comparativo por período (`COMPARATIVE`, producto §167, Imprescindible).** Compara el rango seleccionado contra el **período anterior equivalente** (misma duración, inmediatamente previo: `[from − span − 1ms, from − 1ms]`). Métricas: ingresos, nuevos clientes, nuevas membresías y asistencias; cada una con valor actual, previo, delta y variación relativa (`computeComparison`, pura y test-first: `pct = null` si el anterior fue 0, para no dividir por cero). Reutiliza las mismas agregaciones que los reportes individuales, de modo que nunca divergen. Es **financiero** (incluye ingresos): se gatea con `report:financial` (recepción no lo ve, §6) y, al exportarse, revalida ese permiso como el resto de financieros. La UI muestra tabla (actual/anterior/variación con color semántico + icono) y un gráfico de variación %; la exportación XLSX/CSV/PDF usa el mismo pipeline base64.

---

## 14. Infrastructure — Railway (São Paulo)

PaaS que despliega desde Git. PostgreSQL managed incluido. Región São Paulo (~30-50ms latencia a Lima).

**Por qué se eligió:** deploy con `git push`; sin configurar servidores ni networking; pricing por uso real.
**Ventaja:** ideal para un solo developer; escala automáticamente; logs, métricas y rollbacks incluidos.
**Desventaja:** menos control que AWS; a +100 gyms con tráfico alto puede ser más caro que un VPS. Migración factible porque la app corre en Docker estándar.

### Environments

| Environment | Branch    | Purpose                |
| ----------- | --------- | ---------------------- |
| Production  | `main`    | Sistema en vivo        |
| Staging     | `develop` | Pruebas pre-producción |

---

## 15. Deployment — Docker + GitHub Actions CI/CD

Dockerfile para empaquetar la app. GitHub Actions para CI/CD automático.

**Por qué se eligió:** reproducibilidad total; tests y lint automáticos antes del deploy; contenedor portátil.
**Ventaja:** si un test falla, el deploy no ocurre; migración a cualquier cloud en minutos.
**Desventaja:** setup inicial ~1-2 horas (Dockerfile + workflow).

### CI/CD pipeline

1. `git push` a cualquier rama (o `pull_request` hacia `main`).
2. GitHub Actions corre los gates de calidad, los rápidos primero (fail-fast): `format:check` (Prettier) → `lint` (ESLint) → `typecheck` → tests unitarios + build → integración (RLS + auth contra Postgres real) → build de imágenes Docker → revisión de dependencias.
3. Si todo pasa: Railway auto-deploys desde la rama.

**Fin de línea determinista:** `.gitattributes` (`* text=auto eol=lf`) normaliza todos los archivos de texto a LF en cualquier SO, de modo que `format:check` es reproducible entre plataformas (un working tree en Windows no diverge por CRLF).

---

## 16. Backups — Railway managed + pg_dump → Cloudflare R2

Doble capa de respaldo independiente.

**Por qué se eligió:** para un SaaS con datos de terceros, una sola capa no es suficiente.
**Ventaja:** Railway para recuperación day-to-day; R2 como red de seguridad independiente (egress gratuito).
**Desventaja:** configurar bucket y credenciales.

### Backup strategy

| Layer         | Type                        | Retention             | Recovery                                   |
| ------------- | --------------------------- | --------------------- | ------------------------------------------ |
| Railway       | Point-in-time recovery      | Según plan de Railway | Minutos (automatizado)                     |
| Cloudflare R2 | pg_dump diario (comprimido) | 30 días               | Restauración manual a cualquier PostgreSQL |

---

## 17. Security

Stack de seguridad por capas integrado en NestJS.

| Layer            | Tool                                                        | Purpose                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP headers     | Helmet                                                      | CSP, HSTS, X-Frame-Options                                                                                                                                                                                                                                                                                                                                                                                      |
| Rate limiting    | @nestjs/throttler (rutas Nest) + rate-limit en la capa tRPC | Límite **estricto** por IP en mutaciones públicas (`login`/`refresh`/`logout`) **y** un límite **baseline** por IP en todo `/trpc` (cubre futuras mutaciones), ya que `/trpc` se monta como middleware Express. La IP real se deriva con `trust proxy` (`TRUST_PROXY`: 0 en local, 1 tras el proxy de Railway) para que el bucket no colapse detrás del proxy. Store en memoria (Fase 0) → distribuido (Fase 5) |
| Passwords        | bcrypt                                                      | Hash de contraseñas (argon2 como upgrade futuro)                                                                                                                                                                                                                                                                                                                                                                |
| CORS             | NestJS CORS                                                 | Estricto, solo dominio del frontend                                                                                                                                                                                                                                                                                                                                                                             |
| Input validation | Zod                                                         | Validación de schema en cada procedimiento tRPC                                                                                                                                                                                                                                                                                                                                                                 |
| AuthN / AuthZ    | Procedimientos base tRPC + matriz RBAC                      | Sesión y rol/permiso en cada operación (401/403)                                                                                                                                                                                                                                                                                                                                                                |
| Transport        | HTTPS                                                       | Forzado por Railway (SSL automático)                                                                                                                                                                                                                                                                                                                                                                            |
| Data isolation   | PostgreSQL RLS                                              | Filtrado de filas por tenant                                                                                                                                                                                                                                                                                                                                                                                    |
| Audit trail      | `AuditService` (actor desde el contexto)                    | Registra quién hizo qué, cuándo, para cuál tenant. Se escribe en la **misma transacción** que la operación auditada (Unit of Work): atómico, sin huecos ni estado fantasma                                                                                                                                                                                                                                      |

### Autorización — matriz RBAC central + default-deny

Toda operación que consume la SPA pasa por un procedimiento base de tRPC, nunca por `t.procedure` crudo (salvo los `publicProcedure` explícitos: login/refresh/logout):

| Procedimiento             | Exige                            | Falla con                |
| ------------------------- | -------------------------------- | ------------------------ |
| `publicProcedure`         | nada                             | —                        |
| `protectedProcedure`      | sesión válida (cookie de access) | `UNAUTHORIZED` → **401** |
| `actionProcedure(action)` | permiso del rol según la matriz  | `FORBIDDEN` → **403**    |

- La **matriz RBAC** vive en `packages/shared` (`authz/permissions.ts`) como única fuente de verdad `rol → acciones`, con regla **default-deny** (lo no permitido explícitamente se niega). `apps/api/src/common/authz/permissions.ts` la re-exporta; el **frontend** la consume vía `can(role, action)` para guards de ruta y visibilidad de UI, sin duplicar reglas (Fase 1).
- tRPC mapea el código de `TRPCError` al status HTTP automáticamente; el `errorFormatter` central expone `code` + `message` (+ errores Zod) sin stacktraces.
- **RLS es el backstop a nivel de datos** (aislamiento por tenant), independiente del chequeo de permisos.
- **Frontend:** los guards `beforeLoad` de TanStack Router replican el chequeo (redirigen ante 401 y ocultan/bloquean pantallas por rol, incluso por URL directa). El servidor siempre revalida: el guard del front es solo UX.
- **Acciones de Fase 2:** `cash:read/open/close` (owner/admin/recepción), `cash:expense` (**solo owner/admin**), `payment:read/collect` (owner/admin/recepción), `payment:void` (**solo owner/admin**, anulación auditada), `access:read/checkin` (owner/admin/recepción) y `attendance:read` (owner/admin/recepción: listas de seguimiento y estadísticas). El descuento en el cobro reutiliza `membership:discount` (owner/admin). Recepción opera la caja de su turno y cobra, pero no registra egresos ni anula pagos.
- **Acciones de Fase 3:** `report:read` (owner/admin/recepción: reportes operativos y dashboard), `report:financial` (**solo owner/admin**: ingresos y caja; recepción no ve reportes financieros, producto §6), `report:export` (**solo owner/admin**; la exportación de un reporte financiero revalida además `report:financial`; recepción no exporta, por lo que el frontend oculta los botones de descarga), `communication:read` (owner/admin/recepción: lista de contacto, seguimiento y `wa.me`; el contacto manual por `wa.me` lo abre el navegador, sin acción de envío en el servidor), `settings:read` (owner/admin) y `settings:update` (**solo owner**: configuración de WhatsApp del tenant; en Fase 4 también la activación de módulos y la config del OSE).
- **Acciones de Fase 4 (módulos opcionales):** `product:read` y `product:sell` (owner/admin/recepción: ver catálogo y vender en caja), `product:create`/`product:update` (**solo owner/admin**: gestión del catálogo), `product:delete` (**solo owner**: eliminar = desactivar, preservando historial), `billing:read` (**solo owner/admin**: ver boletas y su estado) y `billing:retry` (**solo owner/admin**: reencolar a mano una boleta fallida; acción de **mutación** separada de la lectura, para no mezclar leer y escribir bajo un mismo permiso). La activación de módulos (`platform.modules.active` es `protectedProcedure`, para el gating de nav de cualquier rol; `platform.modules.update` exige `settings:update`) y la config del OSE reutilizan `settings:update` (solo owner). **Gating por módulo:** además del RBAC, los servicios de Inventory/Billing exigen el módulo activo (`ModulesService.requireEnabled` → `PRECONDITION_FAILED`); un módulo desactivado no opera ni aparece en la UI (el front lo oculta en nav y rutas con `useActiveModules`, y el servidor revalida).

### OWASP top 10 coverage

| Vulnerability             | Mitigation                                                                                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Injection                 | Prisma parameterized queries + Zod input validation                                                                                                            |
| Broken auth               | JWT con expiración corta + refresh tokens + bcrypt                                                                                                             |
| Sensitive data exposure   | HTTPS forzado; sin datos de salud almacenados; secretos por tenant (access_token de WhatsApp) cifrados at-rest (AES-256-GCM, `ENCRYPTION_KEY`)                 |
| Broken access control     | RLS + RBAC central (matriz rol→acciones, default-deny) → 401/403                                                                                               |
| Security misconfiguration | Helmet + CORS estricto                                                                                                                                         |
| XSS                       | Zod input sanitization + React auto-escaping                                                                                                                   |
| CSRF                      | Cookies `SameSite=Lax` + CORS estricto (origen único con credenciales). Suficiente en Fase 0; token CSRF explícito (double-submit / header) → hardening Fase 6 |

---

## 18. Preparado para el futuro

El diseño técnico soporta las funcionalidades marcadas como "fase futura" en el documento de producto:

| Feature           | How the architecture supports it                                                     |
| ----------------- | ------------------------------------------------------------------------------------ |
| Multisede         | `tenant_id` extensible con `location_id`; estructura modular permite módulo Location |
| Portal del socio  | El backend tRPC sirve tanto la SPA admin como una futura app del socio               |
| Otros rubros      | Activación de módulos por tenant; módulo Platform maneja la configuración            |
| Multimoneda       | Schema Prisma soporta campo de moneda; capa de localización                          |
| MFA               | Estrategia TOTP sobre el `TokenService` propio (sin Passport)                        |
| Cloudflare WAF    | Se agrega como reverse proxy sin cambios de código                                   |
| API para terceros | Se agrega capa de controllers REST junto a tRPC                                      |
