// Punto de entrada del paquete de contratos compartidos entre API y Web.
// Solo tipos y validaciones puras (Zod) y constantes de dominio — sin
// dependencias de runtime del backend ni del frontend, para poder consumirse
// desde ambos lados.

// i18n: locale español global para Zod. Fija los mensajes por defecto (tipos,
// NaN, uuid, etc.) en español para TODO mensaje sin texto propio, en back y
// front (importar este paquete aplica la config). Los mensajes específicos de
// cada schema tienen mayor precedencia y se conservan. Resuelto en cada parse,
// por lo que no depende del orden de importación.
import { z } from 'zod';
import { es } from 'zod/locales';

z.config(es());

// Auth
export * from './auth/login.schema.js';

// Dominio
export * from './domain/roles.js';
export * from './domain/document-types.js';
export * from './domain/membership.js';
export * from './domain/payments.js';
export * from './domain/access.js';
export * from './domain/communication.js';
export * from './domain/reports.js';
export * from './domain/modules.js';
export * from './domain/inventory.js';
export * from './domain/billing.js';

// Autorización (matriz RBAC compartida back/front)
export * from './authz/permissions.js';

// Contratos por módulo (Fase 1)
export * from './audit/audit.schema.js';
export * from './clients/client.schema.js';
export * from './memberships/plan.schema.js';
export * from './memberships/membership.schema.js';
export * from './users/user.schema.js';

// Contratos por módulo (Fase 2)
export * from './payments/payment.schema.js';
export * from './payments/cash.schema.js';
export * from './access/access.schema.js';

// Contratos por módulo (Fase 3)
export * from './communication/communication.schema.js';
export * from './reports/report.schema.js';

// Contratos por módulo (Fase 4)
export * from './inventory/product.schema.js';
export * from './inventory/sale.schema.js';
export * from './billing/billing.schema.js';
export * from './platform/modules.schema.js';
