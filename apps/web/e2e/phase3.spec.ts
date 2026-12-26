import { expect, test, type Page } from '@playwright/test';

/**
 * Flujos de Fase 3 por rol contra la app real (seed `demo-gym`):
 *  - Owner ve el reporte Comparativo y la configuración de Comunicación.
 *  - Recepción NO ve las pestañas financieras (Ingresos/Caja/Comparativo): el
 *    gating `report:financial` se valida end-to-end en la UI.
 */
const TENANT = 'demo-gym';
const PASSWORD = 'Password123!';

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Gimnasio').fill(TENANT);
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: /^Hola,/ })).toBeVisible();
}

test('owner ve el reporte comparativo por período', async ({ page }) => {
  await login(page, 'owner@demo.com');
  await page.goto('/reports');

  const comparativeTab = page.getByRole('tab', { name: 'Comparativo' });
  await expect(comparativeTab).toBeVisible();
  await comparativeTab.click();

  await expect(page.getByText(/Comparado con el período anterior/)).toBeVisible();
  // La métrica aparece como celda de la tabla (y también como etiqueta del gráfico).
  await expect(page.getByRole('cell', { name: 'Ingresos (S/)' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Variación' })).toBeVisible();
});

test('owner ve la configuración de comunicación', async ({ page }) => {
  await login(page, 'owner@demo.com');
  await page.goto('/communication');

  await expect(page.getByRole('tab', { name: 'Contacto' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Configuración' })).toBeVisible();
});

test('recepción no ve pestañas financieras en reportes', async ({ page }) => {
  await login(page, 'recepcion@demo.com');
  await page.goto('/reports');

  // Operativas visibles.
  await expect(page.getByRole('tab', { name: 'Clientes' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Asistencia' })).toBeVisible();
  // Financieras ocultas (sin report:financial).
  await expect(page.getByRole('tab', { name: 'Ingresos' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Caja' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Comparativo' })).toHaveCount(0);
});

test('recepción no ve la configuración de comunicación', async ({ page }) => {
  await login(page, 'recepcion@demo.com');
  await page.goto('/communication');

  await expect(page.getByRole('tab', { name: 'Contacto' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Configuración' })).toHaveCount(0);
});
