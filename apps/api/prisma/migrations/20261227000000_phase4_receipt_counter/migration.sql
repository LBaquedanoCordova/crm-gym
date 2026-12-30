-- Correlativo del recibo interno por tenant (Fase 4, refuerzo). Reemplaza el
-- MAX(receipt_number)+1 por un contador reservado atómicamente dentro de la
-- transacción del cobro/venta, eliminando la carrera entre cajas concurrentes.
--
-- Aditiva y reversible (DROP COLUMN). `tenant_settings` ya tiene RLS desde Fase 3;
-- la columna hereda su política (no se toca RLS aquí).

ALTER TABLE "tenant_settings"
  ADD COLUMN "receipt_next_number" INTEGER NOT NULL DEFAULT 1;

-- Backfill: para cada negocio, arranca el contador en MAX(receipt_number)+1 de sus
-- pagos existentes (1 si no tiene pagos), para no colisionar con recibos ya emitidos.
UPDATE "tenant_settings" ts
SET "receipt_next_number" = GREATEST(
  1,
  COALESCE((SELECT MAX(p."receipt_number") FROM "payments" p WHERE p."tenant_id" = ts."tenant_id"), 0) + 1
);
