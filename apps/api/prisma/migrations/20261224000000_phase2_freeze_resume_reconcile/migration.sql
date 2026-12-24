-- Reconciliación de congelamiento (post-Fase 2): al reanudar o renovar se
-- devuelven los días de pausa NO usados. Se registra el inicio de la pausa y,
-- al salir de ella, cuándo se reanudó y cuántos días se consumieron.
--
-- Migración aditiva (hand-written, convención del repo; corre como owner). La
-- tabla `membership_freezes` ya tiene RLS + GRANTs de tabla (Fase 1), que cubren
-- las columnas nuevas; no se tocan políticas ni privilegios.

ALTER TABLE "membership_freezes"
  ADD COLUMN "start_date" DATE,
  ADD COLUMN "resumed_at" DATE,
  ADD COLUMN "effective_days" INTEGER;

-- Backfill del inicio de pausa para registros existentes: el día (zona de Lima,
-- UTC-5) en que se creó el congelamiento. `created_at` se almacena en UTC; se
-- reinterpreta como UTC y se convierte a la hora de pared de Lima antes de tomar
-- la fecha. Las pausas previas se asumen ya consumidas (no se reconcilian
-- retroactivamente: `resumed_at`/`effective_days` quedan nulos).
UPDATE "membership_freezes"
  SET "start_date" = (("created_at" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Lima')::date
  WHERE "start_date" IS NULL;

ALTER TABLE "membership_freezes" ALTER COLUMN "start_date" SET NOT NULL;
