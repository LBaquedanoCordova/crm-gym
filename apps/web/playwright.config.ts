import { defineConfig, devices } from '@playwright/test';

/**
 * Arnés E2E mínimo (Fase 3). Levanta la API (pg-boss deshabilitado) y el front
 * de Vite, y corre un flujo feliz (login → dashboard con KPIs). Requiere la BD
 * migrada y el seed demo aplicado (tenant `demo-gym`). Se amplía en Fase 6.
 *
 * Los servidores los gestiona Playwright vía `webServer`; en local reutiliza los
 * que ya estén corriendo (`pnpm dev`). En CI los arranca él mismo.
 */
const CI = !!process.env.CI;
const WEB_URL = 'http://localhost:5173';
// Sonda de readiness de la API (Terminus): responde 200 cuando la BD está lista.
const API_READY_URL = 'http://localhost:3000/health/ready';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: 1,
  reporter: CI ? [['line'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // pg-boss apagado: el E2E no ejercita los cron, solo el flujo de UI.
      command: 'pnpm --filter @crm-gym/api dev',
      url: API_READY_URL,
      reuseExistingServer: !CI,
      timeout: 180_000,
      stdout: 'pipe',
      stderr: 'pipe',
      // AUTH_RATE_LIMIT_MAX elevado: la suite hace muchos logins por corrida desde la
      // misma IP; el default productivo (10) agotaría el límite anti-fuerza-bruta.
      env: { JOBS_ENABLED: 'false', AUTH_RATE_LIMIT_MAX: '1000' },
    },
    {
      command: 'pnpm --filter @crm-gym/web dev',
      url: WEB_URL,
      reuseExistingServer: !CI,
      timeout: 120_000,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
