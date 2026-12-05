# Arquitectura técnica — CRM Gimnasios

> Decisiones técnicas confirmadas en la fase de selección de tecnologías (2026-12-04). Solo contiene las tecnologías elegidas, sin comparativas ni alternativas descartadas.

## 1. Stack overview

| Component | Technology |
|---|---|
| Architecture pattern | Modular monolith |
| Multi-tenancy | Row-level security (RLS) |
| Backend | NestJS (TypeScript) |
| Database | PostgreSQL |
| ORM | Prisma |
| API | tRPC |
| Frontend | React + Vite (SPA) |
| Auth | Passport.js + JWT |
| Job queue | pg-boss |
| WhatsApp | Meta Cloud API (directa) |
| SUNAT invoicing | OSE vía API REST |
| Reports | ExcelJS + PDFKit |
| Infrastructure | Railway (São Paulo) |
| Deployment | Docker + GitHub Actions CI/CD |
| Backups | Railway managed + pg_dump → Cloudflare R2 |
| Security | Helmet + Throttler + bcrypt + CORS + Zod + Audit log |

---

## 2. Architecture pattern — Modular monolith

Una sola aplicación desplegable con módulos internos bien delimitados. Cada módulo encapsula su dominio (controller, service, repository, DTOs) y se comunica con otros módulos a través de interfaces definidas.

**Por qué se eligió:** balance entre simplicidad de despliegue (un solo proceso) y separación de responsabilidades. Permite extraer módulos a microservicios en el futuro si la escala lo requiere.
**Ventaja:** un solo deploy, un solo repo, debugging directo.
**Desventaja:** los módulos comparten proceso — un error no controlado puede afectar todo el sistema.

### Modules

| Module | Type | Responsibility |
|---|---|---|
| Clients | Core | Registro de clientes, historial, código QR |
| Memberships | Core | Planes, precios, congelamiento, vencimiento |
| Payments | Core | Caja, registro de pagos, arqueo diario |
| Billing | Optional/Activable | Boleta electrónica SUNAT vía OSE |
| Access | Core | Validación de ingreso, registro de asistencia |
| Communication | Core | Mensajes automáticos por WhatsApp |
| Reports | Core | Dashboard, exportación a Excel/CSV y PDF |
| Users | Core | Autenticación, roles, audit log |
| Inventory | Optional/Activable | Catálogo de productos, stock, ventas |
| Platform | Core | Gestión de tenants, configuración, onboarding |

---

## 3. Multi-tenancy — Row-level security (RLS)

Una sola base de datos, un solo schema. Cada tabla tiene una columna `tenant_id`. PostgreSQL RLS policies filtran los datos automáticamente a nivel de BD.

**Por qué se eligió:** aislamiento lógico garantizado por la BD, no solo por el código. Si un query omite el filtro, RLS lo aplica igual.
**Ventaja:** eficiente en recursos (un solo pool de conexiones); migraciones triviales.
**Desventaja:** aislamiento lógico, no físico. Respaldos individuales por tenant requieren extracción por `tenant_id`.

### Implementation pattern

- JWT incluye `tenantId`. Un guard de NestJS lo extrae en cada request.
- Prisma Client Extension ejecuta `SET app.current_tenant = $tenantId` en cada request.
- PostgreSQL RLS policies en cada tabla con scope de tenant: `USING (tenant_id = current_setting('app.current_tenant')::uuid)`.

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

---

## 7. API — tRPC

RPC con tipado end-to-end entre NestJS y React sin generación de código.

**Por qué se eligió:** type-safety total — defines el procedimiento en el backend y el frontend tiene autocompletado instantáneo.
**Ventaja:** elimina errores de sincronización de tipos; excelente DX para un solo developer.
**Desventaja:** acoplado a TypeScript en ambos extremos; no genera Swagger. Si se necesita API pública en el futuro, se agrega una capa REST específica.

---

## 8. Frontend — React + Vite (SPA)

React puro con Vite como bundler. Sin framework encima (no SSR).

**Por qué se eligió:** el CRM es una app autenticada — no necesita SEO ni SSR. Vite ofrece HMR instantáneo.
**Ventaja:** setup simple; acceso al ecosistema completo de componentes React.
**Desventaja:** sin SSR out-of-the-box (irrelevante para este caso).

### Key libraries

| Library | Purpose |
|---|---|
| shadcn/ui + Radix | Component library (accessible, customizable) |
| TanStack Table | Data tables (clients, payments, attendance) |
| TanStack Router | Client-side routing |
| Recharts | Dashboard charts |
| React Hook Form + Zod | Form management with validation |
| @trpc/react-query | tRPC client with React Query caching |

---

## 9. Authentication — Passport.js + JWT

Auth propio con Passport.js (estrategia local) y JWT con `tenantId` + `role`.

**Por qué se eligió:** control total sobre el token. El JWT lleva `userId`, `tenantId` y `role` para que el guard de NestJS configure RLS en cada request.
**Ventaja:** sin dependencias externas ni costos; lógica de roles en la misma BD.
**Desventaja:** implementar login, refresh tokens y password reset manualmente. MFA como mejora futura.

### Token structure

```json
{
  "sub": "user-uuid",
  "tenantId": "tenant-uuid",
  "role": "owner | admin | receptionist",
  "iat": 1234567890,
  "exp": 1234567890
}
```

### Roles (fixed in MVP)

| Role | Permissions |
|---|---|
| Owner | Acceso total, configuración, correcciones auditadas |
| Admin | Igual que owner excepto configuración del tenant |
| Receptionist | Control de acceso, cobros, consulta de clientes |

---

## 10. Job queue — pg-boss (PostgreSQL)

Cola de trabajos que usa PostgreSQL como backend. Sin Redis.

**Por qué se eligió:** jobs dentro de la misma transacción Prisma (atomicidad); cero infraestructura adicional; soporta cron, retries y dead-letter queues.
**Ventaja:** un servicio menos que administrar; los backups de BD incluyen el estado de la cola.
**Desventaja:** mantenido por una sola persona; agrega carga a PostgreSQL (negligible a esta escala).

### Scheduled jobs

| Job | Schedule | Description |
|---|---|---|
| Membership expiration check | Diario 6:00 AM (Lima) | Marca membresías vencidas y en período de gracia |
| WhatsApp reminders | Diario 8:00 AM (Lima) | Envía recordatorios de vencimiento |
| Database backup | Diario 00:00 AM (Lima) | pg_dump a Cloudflare R2 |

---

## 11. WhatsApp integration — Meta Cloud API

Conexión directa a la API oficial de WhatsApp de Meta, sin BSP intermediario.

**Por qué se eligió:** sin costo de intermediario; solo se paga por conversación (~$0.03-0.05/conversación de utilidad en Perú, referencial).
**Ventaja:** control total sobre templates y webhooks; sin límite artificial.
**Desventaja:** configuración inicial manual (Business App, verificación, templates).

### Message templates

| Template | Trigger | Category |
|---|---|---|
| Welcome | Registro de nuevo cliente | Utility |
| Payment confirmation | Pago registrado | Utility |
| Expiration reminder | Membresía por vencer (días configurables) | Utility |

### Implementation pattern

- Cada tenant almacena `phone_number_id` y `access_token` en su configuración.
- `WhatsAppService` genérico: recibe tipo de mensaje, destinatario y parámetros.
- pg-boss maneja retries en caso de fallo de la API.

---

## 12. SUNAT integration — OSE vía API REST

Integración con operador OSE para boleta electrónica. Módulo activable por gym.

**Por qué se eligió:** el OSE resuelve toda la complejidad de SUNAT (firma digital, envío, CDR). Solo se envía un JSON.
**Ventaja:** costo predecible (~S/20-70/gym/mes, referencial); el gym no necesita certificado digital.
**Desventaja:** dependencia del proveedor OSE.

### Implementation pattern

- Interface abstracta `InvoiceProvider` con métodos: `emitBoleta()`, `voidBoleta()`, `getStatus()`.
- Implementación concreta inyectada vía NestJS DI (intercambiable por proveedor OSE).
- Cada tenant que activa facturación almacena credenciales del OSE en su configuración.
- pg-boss maneja retries en caso de fallo del OSE.

---

## 13. Report generation — ExcelJS + PDFKit

Dos librerías especializadas: ExcelJS para `.xlsx` y PDFKit para PDF.

**Por qué se eligió:** ligeras, sin dependencias externas (sin Chromium); generación en memoria (stream).
**Ventaja:** ExcelJS soporta formato, estilos y fórmulas; PDFKit ofrece control total del layout.
**Desventaja:** PDFKit requiere construir el layout manualmente.

### Reports

| Report | Formats | Key data |
|---|---|---|
| Revenue | Excel, PDF | Ingresos por período, desglose por método de pago |
| Clients | Excel, PDF | Activos, vencidos, nuevos registros |
| Attendance | Excel, PDF | Diaria/semanal/mensual, horas pico |
| Cash register | Excel, PDF | Apertura, ingresos, egresos, saldo de cierre |
| Inventory | Excel, PDF | Niveles de stock, ventas, alertas de stock bajo |

---

## 14. Infrastructure — Railway (São Paulo)

PaaS que despliega desde Git. PostgreSQL managed incluido. Región São Paulo (~30-50ms latencia a Lima).

**Por qué se eligió:** deploy con `git push`; sin configurar servidores ni networking; pricing por uso real.
**Ventaja:** ideal para un solo developer; escala automáticamente; logs, métricas y rollbacks incluidos.
**Desventaja:** menos control que AWS; a +100 gyms con tráfico alto puede ser más caro que un VPS. Migración factible porque la app corre en Docker estándar.

### Environments

| Environment | Branch | Purpose |
|---|---|---|
| Production | `main` | Sistema en vivo |
| Staging | `develop` | Pruebas pre-producción |

---

## 15. Deployment — Docker + GitHub Actions CI/CD

Dockerfile para empaquetar la app. GitHub Actions para CI/CD automático.

**Por qué se eligió:** reproducibilidad total; tests y lint automáticos antes del deploy; contenedor portátil.
**Ventaja:** si un test falla, el deploy no ocurre; migración a cualquier cloud en minutos.
**Desventaja:** setup inicial ~1-2 horas (Dockerfile + workflow).

### CI/CD pipeline

1. `git push` a `develop` o `main`.
2. GitHub Actions: install → lint → test → build Docker image.
3. Si todo pasa: Railway auto-deploys desde la rama.

---

## 16. Backups — Railway managed + pg_dump → Cloudflare R2

Doble capa de respaldo independiente.

**Por qué se eligió:** para un SaaS con datos de terceros, una sola capa no es suficiente.
**Ventaja:** Railway para recuperación day-to-day; R2 como red de seguridad independiente (egress gratuito).
**Desventaja:** configurar bucket y credenciales.

### Backup strategy

| Layer | Type | Retention | Recovery |
|---|---|---|---|
| Railway | Point-in-time recovery | Según plan de Railway | Minutos (automatizado) |
| Cloudflare R2 | pg_dump diario (comprimido) | 30 días | Restauración manual a cualquier PostgreSQL |

---

## 17. Security

Stack de seguridad por capas integrado en NestJS.

| Layer | Tool | Purpose |
|---|---|---|
| HTTP headers | Helmet | CSP, HSTS, X-Frame-Options |
| Rate limiting | @nestjs/throttler | Límites por IP y por tenant |
| Passwords | bcrypt | Hash de contraseñas (argon2 como upgrade futuro) |
| CORS | NestJS CORS | Estricto, solo dominio del frontend |
| Input validation | Zod | Validación de schema en cada procedimiento tRPC |
| Transport | HTTPS | Forzado por Railway (SSL automático) |
| Data isolation | PostgreSQL RLS | Filtrado de filas por tenant |
| Audit trail | Prisma middleware | Registra quién hizo qué, cuándo, para cuál tenant |

### OWASP top 10 coverage

| Vulnerability | Mitigation |
|---|---|
| Injection | Prisma parameterized queries + Zod input validation |
| Broken auth | JWT con expiración corta + refresh tokens + bcrypt |
| Sensitive data exposure | HTTPS forzado; sin datos de salud almacenados |
| Broken access control | RLS + guards basados en roles |
| Security misconfiguration | Helmet + CORS estricto |
| XSS | Zod input sanitization + React auto-escaping |
| CSRF | JWT en httpOnly cookie o Authorization header |

---

## 18. Preparado para el futuro

El diseño técnico soporta las funcionalidades marcadas como "fase futura" en el documento de producto:

| Feature | How the architecture supports it |
|---|---|
| Multisede | `tenant_id` extensible con `location_id`; estructura modular permite módulo Location |
| Portal del socio | El backend tRPC sirve tanto la SPA admin como una futura app del socio |
| Otros rubros | Activación de módulos por tenant; módulo Platform maneja la configuración |
| Multimoneda | Schema Prisma soporta campo de moneda; capa de localización |
| MFA | Passport.js soporta estrategia TOTP (add-on) |
| Cloudflare WAF | Se agrega como reverse proxy sin cambios de código |
| API para terceros | Se agrega capa de controllers REST junto a tRPC |
