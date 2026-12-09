-- Equivalente CI del init de docker-compose: el service container de Postgres
-- no monta docker-entrypoint-initdb.d, así que el rol de aplicación (sujeto a
-- RLS) se crea aquí antes de aplicar las migraciones. Credenciales efímeras de CI.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'app_password';
  END IF;
END
$$;

-- El owner (crm_owner) corre migraciones/seed y evade RLS.
ALTER ROLE crm_owner BYPASSRLS;

GRANT CONNECT ON DATABASE crm_gym TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;
