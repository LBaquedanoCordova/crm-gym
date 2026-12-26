-- RLS multi-tenant para las tablas de la Fase 3 (Communication). Mismo patrón que
-- las migraciones RLS previas: ENABLE + FORCE ROW LEVEL SECURITY y una política
-- `tenant_isolation` por tabla, con el predicado fail-closed
-- NULLIF(current_setting('app.current_tenant', true), '')::uuid (USING + WITH CHECK).
--
-- Nota: pg-boss corre con el rol owner (DATABASE_MIGRATION_URL), que evade RLS; los
-- jobs fijan el tenant por negocio (runWithTenant) para las escrituras bajo el rol
-- de aplicación. Las políticas aquí protegen el acceso del rol app_user (runtime).

GRANT SELECT, INSERT, UPDATE, DELETE ON "tenant_settings" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "communication_messages" TO app_user;

-- tenant_settings
ALTER TABLE "tenant_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenant_settings"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- communication_messages
ALTER TABLE "communication_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "communication_messages" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "communication_messages"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);
