-- Bootstrap de PostgreSQL para desarrollo NATIVO (sin Docker).
--
-- Replica lo que hace el init de docker-compose (docker/postgres/init) para quien
-- corre un PostgreSQL 17 instalado en su máquina. Crea el rol owner (BYPASSRLS,
-- para migraciones/seed), la base de datos y el rol de aplicación (no-owner,
-- sujeto a RLS). Es idempotente: se puede ejecutar varias veces sin error.
--
-- Ejecutar UNA vez como superusuario (normalmente `postgres`):
--   psql -U postgres -f scripts/db/bootstrap-local.sql
--
-- Las credenciales coinciden con env.example (solo desarrollo). Si cambias las
-- contraseñas en tu .env, cámbialas también aquí.

-- Roles ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_owner') THEN
    CREATE ROLE crm_owner LOGIN PASSWORD 'owner_password';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'app_password';
  END IF;
END
$$;

-- El owner corre migraciones/seed y evade RLS de forma explícita.
ALTER ROLE crm_owner BYPASSRLS;

-- Base de datos -------------------------------------------------------------
-- CREATE DATABASE no admite IF NOT EXISTS; se genera condicionalmente con \gexec.
SELECT 'CREATE DATABASE crm_gym OWNER crm_owner'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'crm_gym')\gexec

-- Privilegios dentro de la base ---------------------------------------------
\connect crm_gym
-- PG15+ revoca CREATE del esquema public a PUBLIC; el owner debe poder crear
-- las tablas de las migraciones.
ALTER SCHEMA public OWNER TO crm_owner;
-- El rol de aplicación puede conectarse y usar el esquema; los privilegios de
-- tabla (y las políticas RLS) los otorga la migración de RLS corrida por el owner.
GRANT CONNECT ON DATABASE crm_gym TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;

\echo 'Bootstrap OK: rol crm_owner (BYPASSRLS), db crm_gym, rol app_user listos.'
