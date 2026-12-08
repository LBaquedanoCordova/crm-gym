// Re-export centralizado del cliente Prisma generado.
// El generador emite el cliente como TypeScript en src/generated/prisma
// (ver prisma/schema.prisma `output`). Todo el backend importa tipos y valores
// de Prisma desde aquí, nunca desde la ruta generada ni desde '@prisma/client',
// para tener un único punto de acoplamiento con el código generado.
export * from '../generated/prisma/client.js';
