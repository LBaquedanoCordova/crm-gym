-- RLS multi-tenant para las tablas de la Fase 2 (Payments/Cash, Access/Attendance).
-- Mismo patrón que las migraciones RLS previas: ENABLE + FORCE ROW LEVEL SECURITY
-- y una política `tenant_isolation` por tabla, con el predicado fail-closed
-- NULLIF(current_setting('app.current_tenant', true), '')::uuid (USING + WITH CHECK).
--
-- Los privilegios de tabla para app_user ya los cubre `ALTER DEFAULT PRIVILEGES`
-- (migración 20261206000100_enable_rls), porque las migraciones corren como owner.
-- Se repiten GRANTs explícitos por claridad y robustez (idempotentes en la práctica).

GRANT SELECT, INSERT, UPDATE, DELETE ON "cash_register_sessions" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "payments" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "cash_expenses" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "attendances" TO app_user;

-- cash_register_sessions
ALTER TABLE "cash_register_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cash_register_sessions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "cash_register_sessions"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- payments
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "payments"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- cash_expenses
ALTER TABLE "cash_expenses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cash_expenses" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "cash_expenses"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- attendances
ALTER TABLE "attendances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendances" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "attendances"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- Regla de negocio: una sola caja OPEN por tenant (además del enforcement en el
-- servicio). Índice único parcial a nivel de BD.
CREATE UNIQUE INDEX one_open_cash_session
  ON "cash_register_sessions" (tenant_id)
  WHERE status = 'OPEN';
