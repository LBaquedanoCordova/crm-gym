-- RLS multi-tenant para las tablas de la Fase 4 (Inventory + Billing). Mismo patrón
-- que las migraciones RLS previas: ENABLE + FORCE ROW LEVEL SECURITY y una política
-- `tenant_isolation` por tabla, con el predicado fail-closed
-- NULLIF(current_setting('app.current_tenant', true), '')::uuid (USING + WITH CHECK).
--
-- `tenant_settings` y `payments` ya tienen RLS desde fases previas; las columnas
-- añadidas en la migración de schema heredan sus políticas (no se tocan aquí).

GRANT SELECT, INSERT, UPDATE, DELETE ON "products" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "product_sales" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "product_sale_items" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "invoices" TO app_user;

-- products
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "products" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "products"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- product_sales
ALTER TABLE "product_sales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_sales" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "product_sales"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- product_sale_items
ALTER TABLE "product_sale_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_sale_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "product_sale_items"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- invoices
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoices" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "invoices"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);
