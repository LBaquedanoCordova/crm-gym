// Punto de entrada del paquete de contratos compartidos entre API y Web.
// Solo tipos y validaciones puras (Zod) — sin dependencias de runtime del
// backend ni del frontend, para poder consumirse desde ambos lados.
export * from './auth/login.schema.js';
export * from './domain/roles.js';
