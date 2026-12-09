-- Multi-tenancy por Row-Level Security.
-- Las tablas con `tenant_id` quedan aisladas por el GUC `app.current_tenant`.
-- El rol de aplicación (app_user) es no-owner => sujeto a RLS.
-- FORCE asegura que incluso el owner (si no es superusuario) quede sujeto.
-- El rol owner usado por migraciones/seed tiene BYPASSRLS (ver creación de roles).
--
-- Requisito: el rol `app_user` debe existir antes de aplicar esta migración
-- (lo crean el init de Postgres en docker-compose y el paso de setup en CI).

-- Privilegios del rol de aplicación.
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT ON "tenants" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "users" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "refresh_tokens" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "audit_logs" TO app_user;

-- Privilegios por defecto para tablas futuras creadas por el owner (fases 1+).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;

-- users
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "users"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- refresh_tokens
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "refresh_tokens" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "refresh_tokens"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- audit_logs
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "audit_logs"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);
