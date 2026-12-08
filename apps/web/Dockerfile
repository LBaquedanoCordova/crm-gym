# syntax=docker/dockerfile:1

# ------------------------------------------------------------------
# Imagen de desarrollo del SPA web (Vite dev server). Monorepo pnpm;
# se construye desde la raíz. En docker-compose se monta el código como
# volumen para HMR (ver docker-compose.yml). Build de producción → Fase 5.
# ------------------------------------------------------------------

FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /app

# Dependencias del workspace (web necesita el tipo AppRouter del api).
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile

# Código (en compose se sobreescribe con un bind mount para HMR).
COPY . .

EXPOSE 5173
CMD ["pnpm", "--filter", "@crm-gym/web", "dev"]
