-- RLS multi-tenant para las tablas de la Fase 1 (Clients, Memberships).
-- Mismo patrón que la migración de Fase 0: ENABLE + FORCE ROW LEVEL SECURITY y
-- una política `tenant_isolation` por tabla, con el predicado fail-closed
-- NULLIF(current_setting('app.current_tenant', true), '')::uuid (USING + WITH CHECK).
--
-- Los privilegios de tabla para app_user ya los cubre `ALTER DEFAULT PRIVILEGES`
-- (migración 20261206000100_enable_rls), porque las migraciones corren como owner.
-- Se repiten GRANTs explícitos por claridad y robustez (idempotentes en la práctica).

GRANT SELECT, INSERT, UPDATE, DELETE ON "clients" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "membership_plans" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "memberships" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "membership_freezes" TO app_user;

-- clients
ALTER TABLE "clients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clients" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "clients"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- membership_plans
ALTER TABLE "membership_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership_plans" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "membership_plans"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- memberships
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "memberships"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- membership_freezes
ALTER TABLE "membership_freezes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership_freezes" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "membership_freezes"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- Regla de negocio: una sola membresía ACTIVE/FROZEN por cliente (además del
-- enforcement en el servicio). Índice único parcial a nivel de BD.
CREATE UNIQUE INDEX one_active_membership
  ON "memberships" (tenant_id, client_id)
  WHERE status IN ('ACTIVE', 'FROZEN');
