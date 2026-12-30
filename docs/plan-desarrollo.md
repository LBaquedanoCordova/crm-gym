# Plan de desarrollo — CRM Gimnasios

> Decisiones de desarrollo confirmadas para la construcción del producto (2026-12-05). Este documento complementa la definición de producto (`docs/definicion-producto.md`) y la arquitectura técnica (`docs/arquitectura-tecnica.md`): juntos definen **qué** construir, **cómo** construirlo y **cuándo** construirlo.

## 1. Resumen ejecutivo

**Estrategia:** desarrollo híbrido — una fase de fundación técnica seguida de slices verticales por módulo, donde cada módulo se construye completo (esquema BD + backend + frontend) antes de pasar al siguiente.

**Fases:** 7 fases secuenciales, agrupadas por el flujo operativo del gimnasio. Cada fase incluye su propio mini-refinamiento al cierre (bugs, edge cases), con un sprint de refinamiento global al final del proyecto.

**Testing:** TDD selectivo — test-first para lógica de negocio crítica (vencimientos, caja, membresías, permisos), test-after para CRUD y UI. Las capas de testing se activan progresivamente: unit desde la fase 0, integration desde la fase 1, E2E desde la fase 3.

**CI/CD:** pipeline de GitHub Actions + Docker desde la fase de fundación. Deploy a Railway en la fase final. Desarrollo 100% local hasta entonces.

**Gestión de tenants:** multi-tenancy (RLS) desde la fase 0. Los nuevos gimnasios-cliente se crean mediante script de onboarding por terminal (sin panel de administración UI en esta versión).

## 2. Decisiones de diseño del plan

| #   | Decisión                 | Elegido                                    | Alternativas descartadas                              |
| --- | ------------------------ | ------------------------------------------ | ----------------------------------------------------- |
| 1   | Estrategia de desarrollo | Híbrido: fundación + slices verticales     | Capas horizontales; slices verticales puros           |
| 2   | CI/CD e infraestructura  | CI/CD desde la fundación; deploy al final  | Todo al final; CI/CD + staging desde el inicio        |
| 3   | Agrupación de módulos    | Por flujo operativo del gimnasio           | Por dominio de negocio; granular (un módulo por fase) |
| 4   | Refinamiento             | Dual: por fase + sprint final global       | Solo por fase; solo al final                          |
| 5   | Testing                  | TDD selectivo + progresivo                 | TDD estricto; test-after + E2E-focused                |
| 6   | Scope adicional          | Observabilidad fuera del plan inicial      | Incluir observabilidad desde el inicio                |
| 7   | Gestión de tenants       | Multi-tenancy (RLS) + script de onboarding | Panel super-admin UI; clon de repo por cliente        |

## 3. Visión general de fases

| Fase | Nombre                       | Módulos                                   | Qué agrega al producto                             |
| ---- | ---------------------------- | ----------------------------------------- | -------------------------------------------------- |
| 0    | Fundación técnica            | Platform (base), Users (auth)             | Login, multi-tenancy, CI/CD, entorno de desarrollo |
| 1    | Core data                    | Clients, Memberships, Users               | Registrar socios, gestionar planes y usuarios      |
| 2    | Operación diaria             | Payments, Access                          | Cobrar membresías, controlar ingreso al local      |
| 3    | Automatización y visibilidad | Communication, Reports                    | WhatsApp automático, dashboard y reportes          |
| 4    | Módulos opcionales           | Inventory, Billing, Platform (onboarding) | Inventario, boleta SUNAT, activación de módulos    |
| 5    | Producción                   | Platform (infra)                          | Sistema en la nube, backups, servicios externos    |
| 6    | Refinamiento global          | —                                         | E2E cross-module, performance, seguridad, polish   |

**Dependencias:** cada fase requiere que la anterior esté completa. No hay paralelismo entre fases.

**Proceso por fase:**

1. Al iniciar: crear un plan de implementación detallado con tareas, tests exactos y pasos de verificación.
2. Desarrollo: implementar las tareas del plan siguiendo la estrategia de testing (TDD selectivo).
3. Al cerrar: mini-refinamiento (bugs, edge cases, revisión de tests) antes de avanzar a la siguiente fase.

## 4. Fases de desarrollo

### Fase 0: Fundación técnica — ✅ Completa

> **Estado (2026-12-08):** completa y verificada. Build, lint, typecheck y tests (unit + integración RLS/auth) en verde; entorno Docker homologado. Ver "Refinamientos aplicados al cierre" al final de esta sección.

**Alcance:**

| Componente    | Detalle                                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Monorepo      | pnpm workspaces: NestJS (ESM) + React/Vite + Prisma, en un solo repositorio                                                                                                                                                                |
| Docker        | docker-compose con PostgreSQL + api + web para desarrollo local                                                                                                                                                                            |
| CI/CD         | GitHub Actions: lint, typecheck, tests (unit + integración RLS), build + build de imágenes Docker en cada push                                                                                                                             |
| Base de datos | Prisma schema: Tenant, User (rol como enum), RefreshToken, AuditLog. RLS (`ENABLE`+`FORCE`) por `tenant_id`; rol `app_user` no-owner (runtime) vs owner (migración/seed)                                                                   |
| Auth          | `@nestjs/jwt` + `bcrypt` (sin Passport). JWT (`userId`, `tenantId`, `role`) en cookies httpOnly: access corto + refresh con rotación/revocación. Login/refresh/logout como mutaciones tRPC. Contexto tRPC fija el tenant (RLS) por request |
| AuthZ         | Matriz RBAC central (rol→acciones, default-deny) vía procedimientos base tRPC → 401/403. Guards `beforeLoad` en el front (sin acceso por URL sin rol). Rate limiting por IP en mutaciones públicas de tRPC (`login`/`refresh`)             |
| Health        | `@nestjs/terminus`: `/health/live` y `/health/ready` (REST, sin auth; concern de orquestación)                                                                                                                                             |
| Frontend      | React + Vite, TanStack Router (rutas protegidas por rol), shadcn/ui + Radix. Pantalla de login                                                                                                                                             |
| Seed          | Script: tenant de prueba, un usuario por rol (owner, admin, receptionist), datos base                                                                                                                                                      |
| Testing       | Vitest (api y web) + utilidades de test para multi-tenancy                                                                                                                                                                                 |

**Entregables:**

- Login funcional con multi-tenancy (cookies httpOnly + refresh con rotación).
- Base de auditoría: tabla `AuditLog` + `AuditService` (la consulta/pantalla llega en Fase 1).
- Sonda de salud (`@nestjs/terminus`) para healthchecks de contenedor/orquestador.
- Pipeline CI verde.
- Entorno de desarrollo listo con `docker-compose up`.
- Seed script que crea datos de prueba.

**Testing:**

- Unit (Vitest): utilidades base, password/token service, y autorización (401 sin sesión, 403 sin rol).
- Integration (Vitest): test de RLS (acceso cruzado entre tenants bloqueado) contra Postgres real.

**Criterio de "hecho":**

- Un usuario puede hacer login y el JWT incluye `tenantId` + `role`.
- RLS impide acceso cruzado entre tenants (test de integración pasa).
- Pipeline CI ejecuta lint + tests en cada push y pasa.
- `docker-compose up` levanta el entorno completo funcional.
- Seed script crea tenant + usuarios de prueba.

**Refinamientos aplicados al cierre (sin deuda técnica arrastrada):**

- **Sesión end-to-end:** auto-refresh transparente en el cliente tRPC (la sesión no muere al expirar el access); logout robusto que limpia el estado local aunque el servidor falle.
- **Seguridad de auth:** `trust proxy` configurable para derivar la IP real (rate limiting correcto tras proxy); revocación de **toda la familia de sesión** ante detección de reuso de refresh token; auditoría de `refresh`/`logout`/reuso; límite baseline por IP en todo `/trpc` además del estricto en `login`/`refresh`.
- **Contratos compartidos:** paquete `@crm-gym/shared` (schema Zod de login + constantes de roles) consumido por back y front, sin duplicación.
- **Prisma:** adopción del generador `prisma-client` (ESM) con `output` explícito y driver adapter `@prisma/adapter-pg`, preservando las semánticas de RLS.
- **Tests de lógica crítica:** integración de auth (rotación, reuso→revocación de familia, logout idempotente) y tests de guards del front (auth, rol, reverse-guard de login, auto-refresh).
- **a11y / UX:** estados de carga/error/vacío, `aria-describedby` en errores de formulario, `<caption>`/`scope` en tablas, `aria-live` en loaders, error boundary y not-found a nivel router; ESLint con reglas de hooks y a11y en CI.
- **Decisión CSRF:** `SameSite=Lax` + CORS estricto como suficiente para Fase 0, documentada (token CSRF explícito → Fase 6).

> **Fuera de alcance de Fase 0 (correcto, documentado):** build de producción del web (Fase 5), store de rate-limit distribuido y denylist de access tokens (Fase 5/6), observabilidad (fase futura), token CSRF explícito y revisión OWASP completa (Fase 6).

**Nota:** las librerías de UI de datos (TanStack Table, Recharts) se incorporan en las fases con tablas y dashboard (1 y 3); en Fase 0 no se usan aún.

---

### Fase 1: Clients + Memberships + Users — ✅ Completa

**Alcance:**

**Clients:**

- CRUD de clientes (nombres, apellidos, documento DNI/CE/Pasaporte, teléfono/WhatsApp, correo, fecha de nacimiento).
- Búsqueda rápida por nombre o documento.
- Historial completo (membresías, pagos, asistencias).
- Generación de código QR por cliente.

**Memberships:**

- Catálogo de planes por tiempo (mensual, trimestral, semestral, anual).
- Pase diario (walk-in).
- Planes y precios configurables por cada negocio (tenant).
- Una sola membresía activa por cliente.
- Asignación y renovación de membresía.
- Congelamiento/pausa (máx. 7 días por período; extiende vencimiento).
- Control de vencimientos: marcar "por vencer" y "vencido/moroso".
- Período de gracia: 1 día tras el vencimiento.
- Descuentos/promociones (referidos, corporativos, estudiantes) — solo owner/admin.

**Users:**

- CRUD de usuarios internos (empleados del gym).
- Roles fijos: owner, admin, receptionist.
- Permisos por rol según la tabla de roles del documento de producto.
- Registro de auditoría (quién creó/editó/eliminó y cuándo).

**Frontend:** pantallas completas para los tres módulos.

**Entregables:**

- Pantalla de gestión de clientes con búsqueda.
- Pantalla de planes y membresías.
- Gestión de usuarios con roles.
- Historial del cliente (membresías).
- Audit log funcional.

**Testing:**

- **TDD:** lógica de vencimientos, congelamiento (extiende fecha), período de gracia (1 día), permisos por rol.
- **Test-after:** CRUD de clientes/usuarios, búsqueda, UI.
- **Capas:** unit + integration.

**Criterio de "hecho":**

- Registrar un cliente, asignarle un plan, y ver membresía activa con fecha de vencimiento.
- El congelamiento extiende la fecha de vencimiento por los días congelados.
- El período de gracia marca "por vencer" (día de gracia) y "vencido/moroso" (pasado el día).
- Los permisos por rol funcionan (recepción no aplica descuentos ni corrige pagos).
- El audit log registra quién hizo qué y cuándo.

**Refinamientos aplicados al cierre:**

- **Matriz RBAC movida a `packages/shared`** (`authz/permissions.ts`): una sola fuente de verdad `can(role, action)` consumida por el backend (`actionProcedure`) y por el frontend (guards de ruta y visibilidad de UI). `apps/api` la re-exporta.
- **Dinero en `Decimal(10,2)`** (soles) en BD; se expone como `number` en los mappers de vista (evita problemas de serialización de `Decimal` con superjson).
- **Estado de membresía derivado en lectura** (`ACTIVE/UPCOMING/GRACE/EXPIRED/FROZEN/CANCELLED`), no almacenado: en Fase 1 no hay job programado (el job diario 6AM es Fase 3); las listas de "por vencer" y "vencido/moroso" se calculan al consultar. Umbral "por vencer" por defecto: 7 días (`UPCOMING_EXPIRATION_DAYS`, configurable por negocio en fase futura).
- **"Una sola membresía activa por cliente"** reforzada en dos capas: validación en el servicio (dentro de `withTenant`) **e** índice único parcial en BD (`one_active_membership` sobre `status IN ('ACTIVE','FROZEN')`).
- **Congelamiento** modelado como extensión inmediata del vencimiento + registro histórico (`MembershipFreeze`), coherente con "extiende el vencimiento".
- **QR del cliente** vía un `accessCode` estable (UUID) generado al crear; el frontend renderiza el QR con `qrcode.react`.
- **Design system** del frontend definido y documentado (paleta estilo TailAdmin, modo claro/oscuro, tipografía Inter); ver `docs/arquitectura-tecnica.md` §8.
- **Fechas** almacenadas como `@db.Date`; la lógica de negocio calcula a granularidad de día y usa la hora de Lima (UTC-5) para "hoy".

**Refinamientos adicionales de cierre (reforzado, sin deuda hacia Fase 2):**

- **Congelamiento como pausa real:** congelar ahora pone la membresía en `FROZEN` con una ventana `frozenUntil` (además de extender el vencimiento por los días pausados). El estado derivado es `FROZEN` mientras `hoy < frozenUntil` y se reanuda por fecha después; una acción manual **Reanudar** normaliza el estado almacenado (el job diario de Fase 3 hará lo mismo). Antes `FROZEN` estaba declarado en todo el código pero no se escribía nunca.
- **Eliminar cliente = soft-delete:** `clients.remove` desactiva (`isActive=false`) en lugar de borrar; la fila y su historial permanecen en la BD y se ocultan de los listados por defecto (filtro "Mostrar inactivos" + acción **Reactivar**). Evita perder historial por cascada (relevante para pagos en Fase 2).
- **Anti-escalación de privilegios:** solo un OWNER puede crear, promover o gestionar (editar, resetear contraseña, desactivar, eliminar) cuentas OWNER; nadie cambia su propio rol. Antes un ADMIN podía mintear/promover OWNER.
- **Revocación de sesión:** resetear la contraseña o desactivar a un usuario revoca sus refresh tokens vivos en la misma transacción (una sesión robada no sobrevive al reset; un usuario desactivado pierde la sesión de inmediato).
- **Accesibilidad de tablas:** las filas clicables del `DataTable` son operables por teclado (foco visible, Enter/Espacio) con nombre accesible por fila.
- **Contratos:** `renewMembershipSchema` ya no acepta `startDate` (el servicio lo ignoraba); el schema de cliente rechaza fechas de nacimiento futuras.

---

### Fase 2: Payments/Cash + Access/Attendance — ✅ Completa

> **Estado (2026-12-12):** completa y verificada. Build, lint, typecheck, tests unit y de integración (RLS + flujos de caja/acceso) en verde. Ver "Refinamientos aplicados al cierre" al final de esta sección.

**Alcance:**

**Payments:**

- Registro de pago presencial (efectivo, Yape/Plin).
- Apertura de caja con monto inicial.
- Registro de egresos de caja.
- Cierre/arqueo de caja diario.
- Registro de "quién cobró" (usuario que registró el pago).
- Corrección/anulación de pago mal registrado (auditada, solo owner/admin).
- Recibo/comprobante interno no tributario.
- Aplicación de descuentos (solo owner/admin).

**Access:**

- Registro de ingreso por búsqueda manual (nombre/documento).
- Registro de ingreso por lector QR (**deseable**; hardware opcional del negocio).
- Validación de vigencia de membresía al ingresar.
- Registro de asistencia (fecha/hora).
- Alerta a recepción si el cliente está vencido/moroso.
- Aplicación del período de gracia.
- Estadísticas de asistencia (horas pico, frecuencia).
- Detección de clientes en riesgo de abandono (7 días sin asistir).

**Frontend:** pantallas completas para caja y acceso/ingreso.

**Entregables:**

- Pantalla de caja (apertura, cobros, egresos, cierre).
- Flujo de cobro → activación de membresía → recibo interno.
- Pantalla de ingreso/check-in con validación de vigencia.
- Lista de morosos, por vencer y riesgo de abandono.

**Testing:**

- **TDD:** lógica de caja (apertura/cierre/arqueo cuadra), validación de vigencia (vigente/gracia/vencido), cálculo de riesgo de abandono.
- **Test-after:** registro de pagos, ingreso, UI.
- **Capas:** unit + integration.

**Criterio de "hecho":**

- Abrir caja, cobrar una membresía, registrar un egreso, y cerrar con arqueo correcto.
- El pago completo activa la membresía y genera recibo interno.
- El ingreso valida la vigencia y registra la asistencia (fecha/hora).
- Si el cliente está vencido, se muestra alerta; dentro del período de gracia, recepción decide.
- El riesgo de abandono detecta clientes sin asistir 7 días.

**Refinamientos aplicados al cierre:**

- **Cobro atómico unificado:** asignar/renovar membresía + registrar pago + generar recibo ocurren en **una sola transacción** (`PaymentsService.collect` sobre `withTenant`), exigiendo caja abierta. `MembershipsService` expone variantes `assignTx`/`renewTx` que reciben la transacción; los métodos públicos de Fase 1 siguen intactos. Evita membresías activas sin su pago (o pagos huérfanos) ante un fallo intermedio.
- **Anulación ≠ egreso:** la **anulación** (void) de un pago mal registrado es una corrección auditada (`COMPLETED → VOIDED`): no devuelve dinero ni crea un egreso, simplemente ese pago deja de contar en el arqueo (solo suman los `COMPLETED`). El **egreso** es una salida real de efectivo, independiente. Ambos son de owner/admin.
- **Una sola caja abierta por tenant:** garantizado en BD con índice único parcial `one_open_cash_session (tenant_id) WHERE status='OPEN'`; abrir una segunda caja se rechaza.
- **Recibo interno correlativo:** `receiptNumber` correlativo por tenant (`@@unique([tenantId, receiptNumber])`), asignado dentro de la transacción del cobro (no tributario; la boleta electrónica SUNAT sigue en Fase 4).
- **Check-in por código (QR) tipo teclado:** el ingreso acepta `accessCode` (lector QR que actúa como teclado, o tecleo manual) **o** búsqueda por nombre/documento; no requiere cámara (hardware opcional del negocio).
- **Egresos y anulación solo owner/admin; caja operada por recepción:** recepción abre/cierra caja y cobra, pero no registra egresos ni anula pagos (acciones RBAC nuevas: `cash:read/open/close/expense`, `payment:read/collect/void`, `access:read/checkin`, `attendance:read`).
- **Estadísticas de asistencia con Recharts adelantadas a Fase 2:** gráficos de horas pico y frecuencia por día (agregación por hora/día en zona de Lima). El dashboard de KPIs del negocio sigue en Fase 3; aquí solo los charts de asistencia.
- **Snapshot de estado al ingresar:** cada asistencia guarda el `derivedState` de la membresía en el momento del check-in y el `result` (`ALLOWED/GRACE/DENIED`), para trazabilidad.

**Refinamientos adicionales de cierre (reforzado, sin deuda hacia Fase 3):**

- **Invariante de cobro reforzada:** `memberships.assign`/`renew` dejan de exponerse como mutaciones tRPC; la activación y la renovación operativas son **siempre** un cobro atómico (`payments.collect`, que exige caja abierta). Se conservan las variantes internas `assignTx`/`renewTx` del servicio (las usa el cobro) y los métodos de servicio para los tests. Así ya no existe ninguna vía de API para crear una membresía activa sin su pago.
- **Cierre de caja endurecido:** todo el cierre ocurre dentro de la transacción — se re-lee la caja abierta, se computa el arqueo sobre el mismo `tx` (sin ventana para cobros/egresos concurrentes) y se cierra con _compare-and-set_ (`OPEN → CLOSED`) para que dos cierres simultáneos no se pisen (el segundo falla con mensaje claro).
- **Recibo interno imprimible:** el diálogo del recibo tras el cobro ahora ofrece **Imprimir** (área aislada con reglas `@media print`, sin dependencias nuevas). La boleta electrónica SUNAT sigue en Fase 4.
- **Consistencia de design system:** el resultado del check-in (ALLOWED/GRACE/DENIED) usa los tokens semánticos (`success`/`warning`/`destructive`) en lugar de colores crudos de Tailwind, coherente con `Badge`/`StateBadge` y correcto en modo claro/oscuro (el color nunca es el único indicador: icono + texto).
- **"Quién cobró" visible:** la tabla de cobros del turno abierto muestra la columna _Cobró_ (dato ya presente en la vista del pago), además del recibo y el historial.

**Refinamiento post-Fase 2 — sincronización end-to-end de fechas, membresías y pagos (2026-12-21):**

Revisión line-by-line del flujo completo (clientes, planes, membresías, pagos/caja, acceso) a partir de observaciones de uso. Corrige cuatro causas raíz de desincronización entre frontend, backend y BD, con build/lint/typecheck, tests unitarios y de integración en verde y documentación alineada. Decisiones confirmadas por el dueño del producto:

- **Fechas de solo-fecha sin desfase:** nacimiento y vigencia se guardaban bien en BD pero se mostraban un día antes por conversión de zona horaria al formatear. Ahora esas fechas viajan y se muestran como fecha-calendario (sin hora), uniformes en web, backend y BD.
- **Vigencia por mes calendario (inclusive):** el plan deja de medirse en "días fijos" y pasa a meses calendario; paga el 1/12 → vence el 31/12, absorbiendo meses de 28/29/30/31. El pase diario es de un día. Planes existentes migrados automáticamente; membresías ya emitidas conservan su vencimiento.
- **Estado unificado y gating correcto:** "Actual" e "Historial" muestran el mismo estado (derivado a la fecha de hoy), sin la contradicción "vencida/activa". Congelar solo se habilita con 7 días o más de vigencia restante.
- **Pago sincronizado y sin backdating:** el inicio de la membresía es el día del pago; se quitó la fecha de inicio manual. El historial de períodos se arma desde los pagos, por lo que caja y membresía quedan alineados. "Pago seguro": resumen de confirmación antes de registrar + protección contra duplicados; la anulación revierte además la membresía que el cobro activó o renovó.
- **UX de ficha:** URL amigable con código corto por negocio (p. ej. `C-0001`); el documento del cliente es inmutable tras la creación; validación de documento por tipo (DNI 8 dígitos; CE/pasaporte alfanuméricos, longitud flexible).

Detalle técnico en `docs/arquitectura-tecnica.md` (§2, "Refinamientos post-Fase 2"); reglas de negocio en `docs/definicion-producto.md` (§5 y §8).

---

### Fase 3: Communication + Reports/Dashboard — ✅ Completa

**Alcance:**

**Communication:**

- **WhatsApp automático** (Meta Cloud API):
  - Mensaje de bienvenida al registrar un cliente nuevo.
  - Confirmación de pago al registrar el cobro en caja.
  - Recordatorio de vencimiento de membresía (días configurables).
- Comunicación semiautomática por `wa.me` para aviso de riesgo de abandono y otros mensajes.
- Lista de a quién contactar (por vencer, morosos, riesgo de abandono).
- Seguimiento operativo del envío automático (cuántos mensajes se enviaron).

**Reports:**

- **Dashboard (pantalla de inicio):** ingresos del día y del mes, clientes activos, asistencias del día y ocupación por horas, ventas de productos del día (visible solo si el módulo Inventory está activo).
- **Reportes:** ingresos por período (día/semana/mes) separando membresías vs. productos, reportes avanzados comparativos por período, clientes (altas, bajas, renovaciones), morosidad/por vencer, asistencia (horas pico, frecuencia), retención/abandono, caja (cierre diario, quién cobró). El reporte de inventario se agrega en la fase 4 cuando el módulo esté implementado.
- Filtro por rango de fechas en todos los reportes.
- Exportación a Excel/CSV (ExcelJS) y PDF (PDFKit).

**pg-boss:**

- Job diario 6:00 AM (Lima): marca membresías vencidas y en período de gracia.
- Job diario 8:00 AM (Lima): envía recordatorios de vencimiento por WhatsApp.

**Frontend:** dashboard, pantallas de reportes, pantalla de comunicación.

**Entregables:**

- WhatsApp automático funcionando (3 tipos de mensaje).
- Dashboard con KPIs en tiempo real.
- Reportes exportables (Excel + PDF) con filtros.
- Jobs programados ejecutándose.
- Pantalla de seguimiento de envíos.

**Testing:**

- **TDD:** lógica de jobs programados (detección de vencimientos), generación de reportes (cálculos correctos).
- **Test-after:** integración con WhatsApp (mock de Meta Cloud API), UI de dashboard/reportes.
- **Capas:** unit + integration + primeros E2E (flujo completo: registro → cobro → WhatsApp).

**Criterio de "hecho":**

- El registro de un cliente nuevo dispara bienvenida por WhatsApp.
- El cobro en caja dispara confirmación de pago por WhatsApp.
- El job diario detecta vencimientos y envía recordatorios.
- El dashboard muestra datos correctos y actualizados.
- Los reportes se exportan a Excel/CSV y PDF con filtros aplicados.
- La lista de contacto muestra correctamente morosos, por vencer y riesgo de abandono.

**Decisiones y refinamientos de cierre (2026-12-25):**

- **Cadencia de recordatorios — offsets `[7, 1]` + manual (no diario).** El recordatorio de vencimiento se envía en offsets de día configurables por negocio (`TenantSettings.reminderOffsetsDays`, por defecto 7 y 1 días antes), con un tope efectivo de 2 envíos automáticos por ciclo. Se descartó "diario" (texto literal previo del alcance): en la ventana de 7 días implicaría hasta 7 mensajes por cliente/ciclo, hostiga al socio, consume cuota y degrada la **calidad del número** ante Meta (riesgo de que pausen la plantilla). Tras el vencimiento no hay acoso automático: el socio pasa a la lista de **morosos** para seguimiento manual por `wa.me`. El job 8:00 AM corre a diario pero solo envía a las membresías cuyo `endDate − hoy` cae en un offset configurado y que aún no tienen mensaje para ese período (dedup por índice único). Regla de negocio registrada en `docs/definicion-producto.md` (§5 y §8).
- **Patrón outbox para envíos.** El envío a Meta no se acopla a la transacción de alta/cobro: se inserta un `CommunicationMessage` PENDING en la misma transacción y el job se publica tras el commit (reintentos vía pg-boss + un barredor que reencola PENDING atascados). Así un fallo de Meta nunca hace fallar la caja ni el registro de clientes.
- **`TenantSettings` (1:1 con Tenant, RLS)** guarda la configuración de mensajería por negocio (`whatsappEnabled`, `whatsappPhoneNumberId`, `whatsappAccessToken`, flags por tipo de mensaje y offsets). El `access_token` nunca se devuelve a la UI (la API solo expone `whatsappConfigured: boolean`). Punto de extensión para la activación de módulos de Fase 4.
- **WhatsApp en modo log/disabled en local.** El alta real de la cuenta WhatsApp Business, su verificación y las plantillas aprobadas son de Fase 5. Si el tenant no tiene credenciales, el `WhatsAppProvider` registra en log en vez de llamar a Meta; los tests mockean el proveedor. Toda la fase corre en local sin credenciales reales.
- **Normalización de estado de membresía (job 6:00 AM).** El job escribe `EXPIRED` pasada la gracia y **reanuda** automáticamente los congelamientos vencidos (reconcilia el `MembershipFreeze`), cerrando la deuda declarada en el cierre de Fase 1 (antes `EXPIRED`/reanudación eran solo derivados en lectura).
- **Reportes financieros gateados.** Nueva acción `report:financial` (owner/admin) separada de `report:read`: recepción ve reportes operativos pero no los financieros (ingresos, caja), coherente con `docs/definicion-producto.md` §6. El dashboard omite los KPIs financieros cuando el rol no tiene el permiso.
- **"Ventas de productos" oculto hasta Fase 4.** El KPI y el reporte de inventario dependen del módulo Inventory (Fase 4); el resto del dashboard queda completo.
- **Exportación de reportes por base64 vía tRPC.** Las descargas (xlsx/csv/pdf) se devuelven como base64 en una mutación tRPC y el front dispara la descarga, manteniendo "API 100% tRPC" (sin superficie REST nueva).
- **pg-boss in-process (una instancia).** Los cron corren dentro del contenedor API con conexión owner (crea su schema `pgboss` y opera cross-tenant; los handlers fijan el tenant con `runWithTenant`). Con múltiples réplicas el cron se dispararía por réplica: el lock/single-scheduler queda documentado para Fase 5 (hoy 1 instancia). Guard `JOBS_ENABLED` (false en test/CI) para no arrancar pg-boss en los tests.
- **Primeros E2E (Playwright).** Arnés mínimo con un flujo feliz (login → dashboard con KPIs) y job `e2e` en CI (Postgres + migraciones + seed + navegador). Se amplía a flujos cross-module en Fase 6.

Detalle técnico en `docs/arquitectura-tecnica.md` (§2, §10, §11, §13, §17).

**Refinamientos de cierre (2026-12-25), sin deuda hacia Fase 4:**

- **Rango de fechas de reportes en hora de Lima.** El filtro de rango pasó a recibir `YYYY-MM-DD` y resolverse a los límites del día calendario de **Lima** en el backend (antes el front mezclaba medianoche UTC con fin de día en la zona del navegador, desfasando los límites). Coherente end-to-end con el dashboard y el resto del sistema. Los timestamps de los exportes (apertura/cierre de caja) también se formatean en Lima.
- **Export solo para owner/admin en la UI.** Recepción tiene `report:read` pero no `report:export`: el frontend ahora oculta los botones de descarga (antes se mostraban y fallaban con 403). Se corrigió la referencia obsoleta en la doc (`report:export` nunca fue de recepción).
- **`communication:send` retirada.** Era una acción RBAC declarada sin ningún procedimiento que la exigiera (el contacto por `wa.me` lo abre el navegador). Se eliminó para no dejar configuración muerta.
- **Cobertura de pruebas ampliada.** Tests unitarios de los helpers de fecha de Lima (límites de día) y de la matriz RBAC de Fase 3 (reportes/comunicación/settings por rol); integración del outbox de confirmación de pago (encolado en la misma transacción del cobro), de la exportación (base64 XLSX/CSV/PDF) y de los reportes de clientes/asistencia/morosidad/caja.

**Cierre de Fase 3 al 100% (2026-12-26):**

- **Reportes avanzados comparativos por período** (`docs/definicion-producto.md` §167, **Imprescindible**): **implementado**. Nuevo reporte `COMPARATIVE` que compara el rango seleccionado contra el **período anterior equivalente** (misma duración, inmediatamente previo): ingresos, nuevos clientes, nuevas membresías y asistencias, cada métrica con delta y variación %. Gateado por `report:financial` (incluye ingresos; recepción no lo ve, producto §6). UI con tabla + gráfico de variación y exportación Excel/CSV/PDF; lógica pura `computeComparison` test-first. Ya no hay ninguna funcionalidad **Imprescindible** de Fase 3 pendiente.
- **Cifrado at-rest del `whatsappAccessToken`**: el token de WhatsApp (settings del negocio) se guarda **cifrado** (AES-256-GCM, clave `ENCRYPTION_KEY`); se descifra solo en el punto de envío. Habilitar WhatsApp o guardar credenciales exige la clave configurada. Compatibilidad con valores heredados en claro (no había credenciales reales).
- **E2E de Fase 3**: se añaden flujos de UI por rol (owner ve el reporte Comparativo y la configuración de Comunicación; recepción no ve las pestañas financieras ni la configuración), que validan el gating end-to-end. Caché de navegadores de Playwright en CI.

**Diferido a Fase 6 (rastreado):**

- **E2E cross-module completos** (alta → cobro → WhatsApp → ingreso → reporte en una sola corrida, renovación → recordatorio, etc.): el arnés cubre el flujo feliz login → dashboard y los flujos de Fase 3 por rol; la matriz cross-module completa es parte del alcance explícito de Fase 6.

---

### Fase 4: Módulos opcionales — ✅ Completa

> **Estado (2026-12-26):** completa y verificada. Build, lint, typecheck, format, tests unit (web + api) e integración (RLS + flujos de inventario/facturación) en verde. Inventory y Billing quedan como módulos activables por negocio; el OSE corre en **modo log** (sin credenciales reales, que llegan en Fase 5). Ver "Decisiones y refinamientos de cierre" al final de esta sección.

**Alcance:**

**Inventory (activable por negocio):**

- Catálogo de productos con precio y stock.
- Descuento automático de stock al vender.
- Alerta de stock bajo.
- Venta de productos registrada en la misma caja que membresías.
- Reporte de inventario (stock y productos más vendidos).

**Billing (activable por negocio):**

- Boleta electrónica SUNAT vía OSE API REST.
- Emisión en caja al momento del pago presencial (si el negocio la tiene activa).
- Interface abstracta `InvoiceProvider` (intercambiable por proveedor OSE).

**Activación de módulos:**

- Activación/desactivación de módulos opcionales (Inventory, Billing) por tenant.
- Módulo desactivado no aparece en la UI del gym.

**Script de onboarding:**

- Script/migración para crear un tenant nuevo con: usuario owner, configuración base (planes por defecto), módulos activos configurados.
- Ejecución por terminal, sin UI.

**Frontend:** pantallas para inventario y facturación; lógica de ocultación de módulos inactivos.

**Entregables:**

- Inventario funcional con alertas de stock.
- Boleta electrónica SUNAT desde la caja.
- Módulos activables/desactivables por tenant.
- Script de onboarding funcional.
- Reporte de inventario agregado a la sección de reportes.

**Testing:**

- **TDD:** lógica de stock (descuento, alerta), emisión de boleta (formato SUNAT), activación/desactivación de módulos.
- **Test-after:** integración con OSE (mock), UI de módulos opcionales.
- **Capas:** unit + integration + E2E.

**Criterio de "hecho":**

- Vender un producto descuenta el stock y muestra alerta si queda bajo.
- Si el gym tiene facturación activa, el cobro emite boleta electrónica.
- Si el gym no tiene facturación activa, se mantiene el recibo interno.
- Script de onboarding crea un tenant funcional con módulos configurados.
- Un módulo desactivado no aparece en la UI del gym.

**Decisiones y refinamientos de cierre (2026-12-26):**

- **Registro del catálogo por pantalla web (CRUD), no por BD.** El catálogo se gestiona desde `/inventory`: owner/admin crean y editan productos (precio, stock inicial, umbral de stock bajo); recepción solo vende. La reposición/corrección usa una acción **"Ajustar stock"** auditada (`SET`/`ADD`). El seed/onboarding precargan productos de ejemplo solo por conveniencia. (Compras/proveedores siguen **Futura**, producto §5.)
- **Boleta desacoplada de la caja (outbox + resiliencia).** El cobro/venta nunca depende del OSE: se crea un `Invoice` PENDING en la **misma transacción** del pago y un worker de pg-boss lo emite tras el commit, con **reintentos de backoff exponencial** (5 intentos, 10→160 s), **timeout** (`AbortController`, 15 s) e **idempotencia** (clave derivada del `paymentId`; no re-emite una ISSUED). El **correlativo serie-número SUNAT** se reserva de forma atómica **al emitir con éxito** (si el OSE falla, la transacción revierte sin dejar huecos). Un **barredor** reencola PENDING atascados y la UI permite **reintentar** una FAILED. Un OSE caído deja la venta con **recibo interno** al instante.
- **Venta en la misma caja que las membresías.** La venta de productos crea un `Payment` con `kind=PRODUCT` (discriminador nuevo; las membresías son `MEMBERSHIP`), reutilizando arqueo, correlativo de recibo y "quién cobró". El descuento de stock es **atómico y anti-carrera** (`updateMany` con predicado `stock >= cantidad`). La anulación restaura el stock de forma simétrica (owner/admin, caja abierta); si la boleta ya fue emitida, la baja ante SUNAT queda para una fase posterior (nota de crédito).
- **Reglas de negocio documentadas:** boleta sin cliente con documento → **recibo interno** (no boleta); la venta de productos y el cobro de membresía son **flujos separados** (no hay ticket mixto). Ver `docs/definicion-producto.md`.
- **Eliminar = desactivar (soft-delete).** Un producto con historial de ventas no se borra (`onDelete: Restrict`): se desactiva (`isActive=false`), preservando el historial. Solo owner.
- **Script de onboarding por terminal** (`pnpm --filter @crm-gym/api onboard -- --slug=… --name=… --owner-email=… --owner-password=… [--modules=inventory,billing]`), idempotente (aborta si el slug existe), reutilizando el helper `createTenantBaseData()` compartido con el seed (DRY).
- **Cobertura de pruebas:** TDD de la lógica pura de stock (`inventory-rules`) y del formato de boleta SUNAT (`boleta-format`); matriz RBAC de Fase 4; integración (PG real, RLS) de CRUD de productos, venta atómica, stock insuficiente, anulación que restaura stock, outbox de boleta (PENDING→ISSUED, fallo→FAILED+reintento, idempotencia, correlativo sin huecos), billing off → solo recibo y gating de módulo (`PRECONDITION_FAILED`); E2E por rol (owner gestiona y ve Facturación/Configuración; recepción vende pero no gestiona ni ve esas pantallas).

**Refinamientos de cierre (2026-12-27), sin deuda hacia Fase 5:**

- **Anulación de venta alcanzable desde la web (brecha funcional cerrada).** El backend ya restauraba stock (`inventory.void`), pero ningún componente lo invocaba: las ventas aparecían en "Cobros del turno" (Caja) con un botón **Anular** que llamaba a `payments.void`, el cual **rechaza** los pagos `kind=PRODUCT`. Ahora `PublicPayment` expone `kind` y `conceptLabel` ("Venta de productos" vs. el plan), la tabla de Caja muestra la columna **Concepto** y enruta **Anular** por tipo (`inventory.void` para ventas —invalida también el catálogo— y `payments.void` para membresías), con el botón gateado por `product:update` o `payment:void` según el tipo. La venta se anula donde vive el turno (una sola pantalla; el arqueo ya la sumaba).
- **Activación de Facturación consistente (regla única en el servidor).** Se corrigieron dos inconsistencias: `billing.updateConfig` validaba el "activar exige RUC" contra el RUC previo pero persistía el del formulario (podía quedar `billingEnabled=true` con `billingRuc=null`), y `platform.modules.update` (el switch de módulos) activaba Facturación **sin** exigir RUC. Ahora ambas vías exigen RUC (contra el valor escrito y contra el guardado, respectivamente) → `PRECONDITION_FAILED`; el front deshabilita el toggle de Facturación con una nota hasta guardar el RUC. Nunca queda la facturación activa sin RUC (que haría fallar toda boleta).
- **Correlativo del recibo interno sin carrera (refuerzo que toca Fase 2).** El `receiptNumber` se calculaba con `MAX(receiptNumber)+1`, con riesgo de colisión entre cobros/ventas concurrentes (índice único → `P2002`). Se reemplazó por un **contador por tenant** (`TenantSettings.receiptNextNumber`) reservado de forma **atómica** dentro de la transacción del cobro/venta (compartido por `payments.collect` y `sales.sell`); migración aditiva con backfill por tenant. Elimina la carrera sin dejar huecos (el rollback revierte la reserva).
- **E2E del flujo real de venta y anulación (G1 end-to-end).** Nuevo flujo Playwright: owner abre caja, vende un producto sembrado, ve el recibo y el **stock descontado**, luego **anula desde Caja** y ve el **stock restaurado**. Se hizo configurable el límite anti-fuerza-bruta de auth (`AUTH_RATE_LIMIT_MAX`, default productivo 10) y se eleva solo en el arnés E2E (muchos logins por corrida desde la misma IP).

**Refinamientos de cierre (2026-12-28), sin deuda hacia Fase 5:**

- **Anulación de cobro de membresía simétrica con su boleta (bug real cerrado).** Billing aplica también a los cobros de membresía (`payments.collect` encola la boleta en el outbox), pero `payments.void` **ignoraba** el `Invoice` asociado: con Billing activo, anular un cobro con boleta `PENDING`/`FAILED` dejaba que el worker **igual emitiera una boleta real** de un pago anulado, y una boleta ya `ISSUED` quedaba sin bloqueo (la venta sí lo manejaba). Ahora `payments.void` carga la boleta: si está `ISSUED` **bloquea** la anulación (`BAD_REQUEST`; la baja ante SUNAT va por nota de crédito, fase posterior) y si está `PENDING`/`FAILED` la pasa a `VOIDED` en la misma transacción, igual que `inventory.void`. La anulación **no devuelve dinero** (regla de negocio intacta); esto rige solo el documento tributario. Integración nueva en `payments.integration-spec` (PENDING→VOIDED; ISSUED rechazado).
- **Invariante de RUC también en el alta (onboarding/seed).** `createTenantBaseData` podía nacer con `billingEnabled=true` y `billingRuc=null` (vía `onboard.ts --modules=billing` sin `--ruc`), violando la regla única que el servidor ya exigía en `billing.updateConfig` y `platform.modules.update`. Ahora el alta **lanza** si se pide el módulo `billing` sin un RUC de 11 dígitos, y el CLI lo verifica antes de tocar la BD. Integración nueva en `modules.integration-spec` (sin RUC lanza y no crea; con RUC crea y persiste).
- **Endurecimientos (sin cambio de contrato).** `products.service.list` y el `topProducts` del reporte de inventario acotan filas con `take` defensivo (regla "always LIMIT" de `database-design`). El reintento de boleta pasó a una acción RBAC dedicada **`billing:retry`** (owner/admin), separando la mutación de la lectura (`billing:read`), cubierta en la matriz de permisos.

**Refinamientos de cierre (2026-12-29) — auditoría línea a línea, sin deuda hacia Fase 5:**

- **Concurrencia y resiliencia (backend).** La emisión de boleta dejó de retener el lock de `tenant_settings` durante la llamada al OSE (reserva/persistencia del correlativo en tx corta → OSE fuera de tx → `ISSUED` por compare-and-set); la anulación de venta/cobro es idempotente por compare-and-set sobre `status` (una doble anulación concurrente ya no restaura stock dos veces) y bloquea si la boleta está `ISSUED`; `issueDate` se fecha en día calendario de Lima; `adjustStock ADD` es atómico (`increment` con guard, sin _lost update_). Detalle en `arquitectura-tecnica.md §2`.
- **Gating de módulo coherente.** Las lecturas de Inventario/Facturación exigen el módulo activo (defensa en profundidad); la configuración, el reintento y la **anulación** quedan sin gate (corregir datos históricos siempre es posible). El alta de un producto con nombre de uno desactivado **reactiva** la fila (una sola fila por nombre; sin migración nueva).
- **Pruebas que demuestran el comportamiento.** Integración nueva: reporte de inventario (orden de más vendidos, excluye anuladas, `lowStock`), venta→boleta con Billing ON, **concurrencia real** (dos ventas de la última unidad → exactamente una gana, stock nunca negativo; dos cobros → recibos consecutivos sin `P2002`), doble anulación restaura stock una vez, gating y anulación con módulo apagado, reactivación por nombre, y **aislamiento RLS cross-tenant** de las tablas de Fase 4 (`products`, `product_sale_items`, `invoices`, `tenant_settings`). Unidad nueva: resiliencia del outbox (política de backoff y barredor de `PENDING`) y UI del diálogo de venta (tope por stock, total, copy boleta/recibo). E2E robustecido (selección por `aria-label`, no por índice de columna; limpia el producto que crea).
- **CI con gate de cobertura por archivo.** El job `unit` corre `test:cov` con umbrales **por archivo** sobre la lógica pura (reglas de membresía, formato de boleta, plantillas, cifrado, resiliencia del outbox); la lógica de servicios se cubre por integración, por lo que no se fija un umbral global (sería engañoso).

**Diferido a Fase 5 (rastreado, NO es deuda de Fase 4):**

- **OSE real.** `OseInvoiceProvider` corre en **modo log**; las credenciales de producción, el cliente HTTP real y sus tests van en Fase 5 (ya contemplado en el alcance de Fase 5).
- **Nota de crédito.** Dar de baja ante SUNAT una boleta ya `ISSUED` (hoy la anulación queda bloqueada para boletas emitidas).
- **Build de producción del web** (`Dockerfile` estático/nginx) y `docker-compose.prod` (parte del deploy de Fase 5).
- **Aritmética de dinero end-to-end con `Prisma.Decimal`** (hoy `Number()` + `round2`, correcto a la escala de un gimnasio).
- **Ledger `StockMovement`** (hoy stock mutable + auditoría del delta en JSON — decisión documentada).

---

### Fase 5: Deploy + Production

**Alcance:**

| Componente        | Detalle                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| Railway           | Configuración de producción. Staging si aplica. Región São Paulo                                  |
| Dominio + SSL     | Dominio personalizado con SSL automático (Railway)                                                |
| Cloudflare R2     | Backups diarios: pg_dump comprimido, retención 30 días                                            |
| pg-boss           | Jobs programados en producción (vencimientos 6AM, recordatorios 8AM, backup 00AM)                 |
| WhatsApp Business | Cuenta dedicada, verificación de empresa ante Meta, templates aprobados                           |
| OSE               | Credenciales de producción para gyms que activen facturación                                      |
| Configuración     | Variables de entorno, secrets, configuración por environment                                      |
| Hardening         | Helmet, CORS estricto (solo dominio frontend), rate limiting (`@nestjs/throttler`), HTTPS forzado |

**Entregables:**

- Sistema desplegado y accesible por URL con dominio propio.
- Backups automáticos funcionando.
- Jobs programados en producción.
- WhatsApp con templates aprobados.
- OSE configurado para emisión real.

**Testing:**

- Smoke tests en producción (login, CRUD básico, caja).
- Verificación de backups (restauración de prueba).
- Verificación de jobs programados en producción.

**Criterio de "hecho":**

- El sistema es accesible por URL con dominio propio + SSL.
- Los backups diarios se ejecutan y almacenan en Cloudflare R2.
- Los jobs programados corren en producción.
- WhatsApp envía mensajes con templates aprobados por Meta.
- OSE configurado para emisión real de boletas (si aplica).
- Helmet, CORS, rate limiting y HTTPS activos.

---

### Fase 6: Refinamiento global + QA

**Alcance:**

- **E2E cross-module:** tests de flujos completos del documento de producto:
  - Alta de cliente → asignación de plan → cobro → WhatsApp bienvenida + confirmación → ingreso → reporte.
  - Renovación → cobro → recordatorio automático.
  - Congelamiento → extensión de vencimiento.
  - Venta de producto → descuento de stock → reporte de inventario.
  - Cierre de caja → arqueo.
- **Performance:** tiempos de carga, queries lentas, optimización de índices.
- **Seguridad:** revisión OWASP top 10, verificación de RLS, permisos por rol.
- **UI/UX:** consistencia visual, responsive, edge cases, mensajes de error.
- **Validación de producto:** revisión completa contra `docs/definicion-producto.md` — cada funcionalidad marcada como **Imprescindible** debe estar implementada y probada.

**Entregables:**

- Suite de E2E tests cubriendo los flujos principales.
- Correcciones de performance aplicadas.
- Checklist de seguridad revisado.
- UI pulida y consistente.

**Criterio de "hecho":**

- E2E tests pasan para los flujos principales del producto.
- No hay queries con tiempos inaceptables.
- Checklist OWASP top 10 cubierto.
- Producto usable end-to-end sin errores evidentes.
- Todas las funcionalidades **Imprescindible** del documento de producto están implementadas y probadas.

---

## 5. Estrategia de testing

### 5.1 Enfoque general

**TDD selectivo + progresivo:** test-first para lógica de negocio crítica; test-after para CRUD, UI e integraciones con servicios externos.

### 5.2 Capas de testing

| Capa              | Se activa en | Qué cubre                                                  | Enfoque                                       |
| ----------------- | ------------ | ---------------------------------------------------------- | --------------------------------------------- |
| Unit tests        | Fase 0       | Lógica de negocio, utilidades, transformaciones            | TDD para lógica crítica; test-after para CRUD |
| Integration tests | Fase 1       | Endpoints tRPC, queries con RLS, interacción entre módulos | Test-after con BD real (no mocks de BD)       |
| E2E tests         | Fase 3       | Flujos completos frontend → backend → BD                   | Flujos críticos del negocio                   |

### 5.3 TDD obligatorio

La lógica de negocio crítica se desarrolla con test-first. Un error aquí tiene impacto directo en el negocio del gimnasio:

| Dominio                   | Fase | Qué se testea                                            |
| ------------------------- | ---- | -------------------------------------------------------- |
| Vencimiento de membresías | 1    | Cálculo de fechas, estado vigente → por vencer → vencido |
| Congelamiento             | 1    | Extensión correcta de fecha de vencimiento               |
| Período de gracia         | 1    | 1 día, transición de estados                             |
| Permisos por rol          | 1    | Qué puede y no puede hacer cada rol                      |
| Caja y arqueo             | 2    | Apertura, cobros, egresos, cierre, cuadre                |
| Activación de membresía   | 2    | Pago completo activa la membresía                        |
| Validación de vigencia    | 2    | Vigente, gracia o vencido al ingresar                    |
| Riesgo de abandono        | 2    | Detección a los 7 días sin asistir                       |
| Jobs programados          | 3    | Detección de vencimientos, envío de recordatorios        |
| Generación de reportes    | 3    | Cálculos correctos de ingresos, morosidad, asistencia    |
| Lógica de stock           | 4    | Descuento al vender, alerta de stock bajo                |
| Emisión de boleta         | 4    | Formato SUNAT correcto                                   |
| Activación de módulos     | 4    | Módulo activo/inactivo por tenant                        |
| RLS                       | 0–6  | Aislamiento de datos entre tenants en cada fase          |

### 5.4 Test-after

Para código que no involucra lógica de negocio compleja:

- Operaciones CRUD (crear, leer, actualizar, eliminar).
- Búsquedas y filtros.
- Componentes de UI.
- Integraciones con servicios externos (WhatsApp, OSE) usando mocks.

### 5.5 Refinamiento de testing

- **Por fase:** cada fase cierra con un mini-refinamiento que incluye revisión de edge cases y corrección de bugs.
- **Sprint final (Fase 6):** E2E cross-module, performance, seguridad y validación completa contra el documento de producto.

## 6. Buenas prácticas

### 6.1 Arquitectura

- **Modular monolith:** cada módulo encapsula controller, service, repository y DTOs. Comunicación entre módulos a través de interfaces definidas.
- **Prisma como fuente de verdad:** el schema Prisma define los modelos; genera tipos TypeScript y migraciones predecibles.
- **RLS en cada tabla:** toda tabla con `tenant_id` tiene RLS policy (`ENABLE`+`FORCE`). Una extensión de Prisma Client fija `app.current_tenant` (desde un `AsyncLocalStorage`) en una **transacción interactiva** por operación; las mutaciones que requieren atomicidad usan el Unit of Work `withTenant`. El runtime se conecta con el rol `app_user` (no-owner, sujeto a RLS).
- **Zod + tRPC:** validación de input en cada procedimiento tRPC con esquemas Zod.
- **AuthN/AuthZ transversal:** procedimientos base de tRPC (`protected`/`action`) exigen sesión y rol/permiso en cada operación (matriz RBAC central, default-deny) → 401/403.
- **Audit log transversal (atómico):** `AuditService.record(input, tx)` registra quién hizo qué, cuándo, para cuál tenant, en la **misma transacción** (`withTenant`) que la operación auditada — el cambio y su auditoría commitean o se revierten juntos.

### 6.2 Código

- **Código en inglés:** nombres de módulos, variables, funciones y archivos en inglés.
- **Conventional commits:** mensajes semánticos (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`).
- **Commits frecuentes:** un commit por unidad de trabajo completada (test + implementación).

### 6.3 Proceso

- **Al inicio de cada fase:** crear un plan de implementación detallado con tareas, tests exactos y pasos de verificación.
- **Al cierre de cada fase:** mini-refinamiento (bugs, edge cases, revisión de tests) antes de avanzar.

## 7. Fases futuras

Funcionalidades que quedan preparadas en la arquitectura pero no se implementan en este ciclo:

| Funcionalidad                                         | Por qué queda fuera                                         | Cómo la arquitectura lo soporta                                        |
| ----------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Panel super-admin UI                                  | Innecesario con pocos clientes; se usa script de onboarding | Tabla Tenant + estructura Platform module lista                        |
| Observabilidad (logging + error tracking)             | Prioridad menor al inicio                                   | NestJS logger extensible; se agrega Sentry sin cambios de arquitectura |
| Aviso automático de riesgo de abandono (WhatsApp API) | Hoy es por `wa.me` manual                                   | pg-boss + WhatsApp service ya implementados; solo falta un job nuevo   |
| Portal/app del socio                                  | El socio no accede al sistema en esta versión               | tRPC puede servir otra SPA; auth extensible                            |
| Multisede                                             | Un solo local por negocio en esta versión                   | `tenant_id` extensible con `location_id`                               |
| Permisos configurables por negocio                    | Roles fijos en esta versión                                 | Tabla de permisos extensible                                           |
| Control de personal                                   | Fuera del alcance del producto                              | Módulo separado agregable al monolito                                  |
