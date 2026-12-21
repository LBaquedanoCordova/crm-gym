-- Refinamientos post-Fase 2: vigencia por unidad (mes calendario / día), código
-- corto de cliente por negocio, e idempotencia + snapshot de reversión en pagos.
-- Migración hand-written (convención del repo). Corre como owner.

-- ============================================================================
-- membership_plans: duración por unidad (DAY | MONTH) en lugar de duration_days.
-- ============================================================================
CREATE TYPE "PlanDurationUnit" AS ENUM ('DAY', 'MONTH');

ALTER TABLE "membership_plans"
  ADD COLUMN "duration_unit" "PlanDurationUnit" NOT NULL DEFAULT 'MONTH',
  ADD COLUMN "duration_value" INTEGER;

-- Backfill desde duration_days: 30→MONTH/1, 90→MONTH/3, 180→MONTH/6, 365→MONTH/12,
-- 1→DAY/1; cualquier otro valor se conserva como DAY/<n> (fallback seguro).
UPDATE "membership_plans" SET
  "duration_unit" = CASE
    WHEN "duration_days" IN (30, 90, 180, 365) THEN 'MONTH'::"PlanDurationUnit"
    ELSE 'DAY'::"PlanDurationUnit"
  END,
  "duration_value" = CASE
    WHEN "duration_days" = 30 THEN 1
    WHEN "duration_days" = 90 THEN 3
    WHEN "duration_days" = 180 THEN 6
    WHEN "duration_days" = 365 THEN 12
    ELSE "duration_days"
  END;

ALTER TABLE "membership_plans" ALTER COLUMN "duration_value" SET NOT NULL;
ALTER TABLE "membership_plans" DROP COLUMN "duration_days";

-- ============================================================================
-- clients: código corto por negocio (correlativo por tenant), para la URL/ficha.
-- ============================================================================
ALTER TABLE "clients" ADD COLUMN "code" TEXT;

WITH numbered AS (
  SELECT
    "id",
    'C-' || LPAD(
      (ROW_NUMBER() OVER (PARTITION BY "tenant_id" ORDER BY "created_at", "id"))::text,
      4, '0'
    ) AS code
  FROM "clients"
)
UPDATE "clients" c SET "code" = n.code
FROM numbered n
WHERE c."id" = n."id";

ALTER TABLE "clients" ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX "clients_tenant_id_code_key" ON "clients"("tenant_id", "code");

-- ============================================================================
-- payments: "pago seguro" — idempotencia y snapshot del período previo para la
-- reversión (void) de una renovación; período de vigencia que cada pago activó
-- (para armar el historial de membresías desde los pagos).
-- ============================================================================
ALTER TABLE "payments"
  ADD COLUMN "idempotency_key" TEXT,
  ADD COLUMN "prev_membership" JSONB,
  ADD COLUMN "period_start" DATE,
  ADD COLUMN "period_end" DATE,
  ADD COLUMN "plan_id" UUID;

-- Backfill best-effort del período y el plan desde la membresía vinculada
-- (demo/legado). La renovación es en sitio, por lo que los pagos antiguos de una
-- misma membresía comparten el período/plan actual; los cobros nuevos guardan su
-- período y plan exactos.
UPDATE "payments" p SET
  "period_start" = m."start_date",
  "period_end"   = m."end_date",
  "plan_id"      = m."plan_id"
FROM "memberships" m
WHERE p."membership_id" = m."id";

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "payments_tenant_id_plan_id_idx" ON "payments"("tenant_id", "plan_id");

-- Única por tenant (NULLs distintos en Postgres: los pagos previos sin clave no chocan).
CREATE UNIQUE INDEX "payments_tenant_id_idempotency_key_key"
  ON "payments"("tenant_id", "idempotency_key");
