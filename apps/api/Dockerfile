# syntax=docker/dockerfile:1

# ------------------------------------------------------------------
# Imagen del API NestJS (ESM). Monorepo pnpm; se construye desde la raíz:
#   docker build -f apps/api/Dockerfile -t crm-gym-api .
# ------------------------------------------------------------------

FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
# Prisma (motor binario) necesita openssl y certificados en Debian slim.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /app

# ---- Dependencias (capa cacheable: solo manifiestos) ----
FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile --filter @crm-gym/api...

# ---- Build (compila shared, genera Prisma Client y compila a dist/) ----
FROM deps AS build
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY tsconfig.base.json tsconfig.base.json
# El paquete compartido se compila antes del API (que lo consume ya construido).
RUN pnpm --filter @crm-gym/shared build \
  && pnpm --filter @crm-gym/api db:generate \
  && pnpm --filter @crm-gym/api build

# ---- Runtime ----
# Nota de diseño (Fase 0): la imagen conserva el workspace instalado (incluye el
# CLI de Prisma, devDependency) porque el arranque aplica `prisma migrate deploy`
# —en compose la BD solo existe en runtime, no en build—. Un slim agresivo
# (`pnpm deploy --prod`) quitaría ese CLI y rompería la migración de arranque;
# mover `prisma` a `dependencies` lo repondría pero reclasificaría sus advisories
# transitivas a scope RUNTIME y las metería en el gate de seguridad. El slim real
# = DESACOPLAR la migración del arranque (paso de release), decisión de Fase 5.
FROM base AS runtime
ENV NODE_ENV=production
# Se copia el workspace ya instalado y compilado (preserva el store pnpm).
COPY --from=build /app /app
# Usuario no-root.
RUN useradd --system --uid 1001 --create-home appuser \
  && chown -R appuser:appuser /app
USER appuser
WORKDIR /app/apps/api
EXPOSE 3000
# Aplica migraciones (rol owner vía directUrl) y arranca el servidor ESM.
CMD ["sh", "-c", "pnpm db:migrate && node dist/main.js"]
