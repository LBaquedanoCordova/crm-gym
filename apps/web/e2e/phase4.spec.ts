import { expect, test, type Page } from '@playwright/test';

/**
 * Flujos de Fase 4 por rol contra la app real (seed `demo-gym`, con Inventory y
 * Billing activos y productos de muestra):
 *  - Owner gestiona el catálogo (crea un producto), ve la alerta de stock bajo, la
 *    pantalla de Facturación y la activación de módulos en Configuración.
 *  - Recepción ve el inventario y puede vender, pero NO gestiona el catálogo ni ve
 *    Facturación/Configuración: el gating por rol y por módulo se valida end-to-end.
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

test('owner ve el catálogo con alerta de stock bajo y crea un producto', async ({ page }) => {
  await login(page, 'owner@demo.com');
  await page.goto('/inventory');

  await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible();
  // Producto sembrado con stock por debajo del umbral → badge de stock bajo.
  await expect(page.getByText('Toalla de gimnasio')).toBeVisible();
  await expect(page.getByText('Stock bajo').first()).toBeVisible();

  const uniqueName = `Pre-entreno ${Date.now()}`;
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Nombre').fill(uniqueName);
  await page.getByLabel('Precio (S/)').fill('18');
  await page.getByLabel('Stock inicial').fill('15');
  await page.getByRole('button', { name: 'Crear producto' }).click();

  await expect(page.getByText(uniqueName)).toBeVisible();
});

test('owner ve la pantalla de facturación con boletas', async ({ page }) => {
  await login(page, 'owner@demo.com');
  await page.goto('/billing');

  await expect(page.getByRole('heading', { name: 'Facturación' })).toBeVisible();
  // El seed emitió una boleta (modo log) con serie B001 (correlativo a 8 dígitos).
  await expect(page.getByText('B001-00000001')).toBeVisible();
});

test('owner activa módulos desde configuración', async ({ page }) => {
  await login(page, 'owner@demo.com');
  await page.goto('/settings');

  await expect(page.getByRole('heading', { name: 'Configuración' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Módulos opcionales' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Facturación electrónica (SUNAT / OSE)' }),
  ).toBeVisible();
});

test('recepción ve inventario y puede vender, pero no gestiona el catálogo', async ({ page }) => {
  await login(page, 'recepcion@demo.com');
  await page.goto('/inventory');

  await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible();
  // Puede vender (product:sell) pero no crear (product:create oculto para recepción).
  await expect(page.getByRole('button', { name: 'Vender' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nuevo producto' })).toHaveCount(0);
});

test('recepción no ve Facturación ni Configuración en el nav', async ({ page }) => {
  await login(page, 'recepcion@demo.com');

  // Inventario sí (product:read + módulo activo); Facturación no (sin billing:read);
  // Configuración no (sin settings:update).
  await expect(page.getByRole('link', { name: 'Inventario', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Facturación', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Configuración', exact: true })).toHaveCount(0);
});
