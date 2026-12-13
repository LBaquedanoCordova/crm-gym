// Punto de entrada del paquete de contratos compartidos entre API y Web.
// Solo tipos y validaciones puras (Zod) y constantes de dominio — sin
// dependencias de runtime del backend ni del frontend, para poder consumirse
// desde ambos lados.

// Auth
export * from './auth/login.schema.js';

// Dominio
export * from './domain/roles.js';
export * from './domain/document-types.js';
export * from './domain/membership.js';
export * from './domain/payments.js';
export * from './domain/access.js';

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
