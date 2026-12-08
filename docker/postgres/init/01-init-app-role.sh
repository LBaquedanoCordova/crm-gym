#!/bin/bash
# Se ejecuta una sola vez, al inicializar el volumen de Postgres (docker-compose).
# Corre como superusuario POSTGRES_USER (= owner del CRM) sobre POSTGRES_DB.
# Crea el rol de aplicación (no-owner, sujeto a RLS) y asegura BYPASSRLS en el owner
# para migraciones/seed.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${POSTGRES_APP_USER}') THEN
      CREATE ROLE "${POSTGRES_APP_USER}" LOGIN PASSWORD '${POSTGRES_APP_PASSWORD}';
    END IF;
  END
  \$\$;

  -- El owner (ejecuta migraciones y seed) evade RLS de forma explícita.
  ALTER ROLE "${POSTGRES_USER}" BYPASSRLS;

  -- El rol de aplicación puede conectarse y usar el esquema; las tablas y sus
  -- privilegios se otorgan en la migración de RLS.
  GRANT CONNECT ON DATABASE "${POSTGRES_DB}" TO "${POSTGRES_APP_USER}";
  GRANT USAGE ON SCHEMA public TO "${POSTGRES_APP_USER}";
EOSQL

echo "Rol de aplicación '${POSTGRES_APP_USER}' listo; owner con BYPASSRLS."
