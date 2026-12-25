import { expect, test } from '@playwright/test';

/**
 * Flujo feliz: un OWNER del tenant demo inicia sesión y ve el dashboard con sus
 * KPIs. Usa las credenciales del seed (`demo-gym` / owner@demo.com).
 */
const DEMO = {
  tenantSlug: 'demo-gym',
  email: 'owner@demo.com',
  password: 'Password123!',
};

test('login lleva al dashboard con KPIs', async ({ page }) => {
  await page.goto('/');

  // Sin sesión, la app redirige a /login.
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel('Gimnasio').fill(DEMO.tenantSlug);
  await page.getByLabel('Correo').fill(DEMO.email);
  await page.getByLabel('Contraseña').fill(DEMO.password);
  await page.getByRole('button', { name: 'Ingresar' }).click();

  // Tras autenticarse, vuelve al inicio (dashboard).
  await expect(page).toHaveURL(new RegExp(`${'http://localhost:5173'}/?$`));
  await expect(page.getByRole('heading', { name: /^Hola,/ })).toBeVisible();

  // KPI siempre presente (no gateado por permiso financiero).
  await expect(page.getByText('Clientes activos')).toBeVisible();
});
