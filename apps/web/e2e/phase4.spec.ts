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

/** Asegura que haya una caja abierta (el seed deja una; si no, la abre con S/0). */
async function ensureCashOpen(page: Page): Promise<void> {
  await page.goto('/cash');
  const openButton = page.getByRole('button', { name: 'Abrir caja' });
  if (await openButton.isVisible().catch(() => false)) {
    await openButton.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Abrir caja' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Cobros del turno' })).toBeVisible();
}

/**
 * Lee el stock actual de un producto desde la tabla de Inventario. Ancla la celda
 * por nombre de producto (`aria-label`), no por índice de columna: añadir o reordenar
 * columnas no rompe el test, y el selector coincide con lo que anuncia un lector de
 * pantalla.
 */
async function stockOf(page: Page, product: string): Promise<number> {
  await page.goto('/inventory');
  const cell = page.getByLabel(`Stock de ${product}`);
  await expect(cell).toBeVisible();
  return Number.parseInt((await cell.innerText()).trim(), 10);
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

  // Limpieza: desactivar el producto recién creado para no acumular filas entre
  // corridas (de paso cubre el flujo de baja desde el menú de acciones + confirmación).
  await page.getByRole('button', { name: `Acciones de ${uniqueName}` }).click();
  await page.getByRole('menuitem', { name: 'Desactivar' }).click();
  const confirmDialog = page.getByRole('alertdialog');
  await expect(
    confirmDialog.getByRole('heading', { name: '¿Desactivar el producto?' }),
  ).toBeVisible();
  await confirmDialog.getByRole('button', { name: 'Desactivar' }).click();
  await expect(
    page.getByRole('row', { name: new RegExp(uniqueName) }).getByText('Inactivo'),
  ).toBeVisible();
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

/**
 * Flujo real de venta y anulación (G1 end-to-end): el owner vende un producto en caja,
 * ve el recibo y el stock descontado; luego anula la venta DESDE Caja (la venta vive
 * en el turno) y el stock se restaura. Valida la sincronización BD↔back↔front completa.
 */
test('owner vende un producto, ve el recibo y el stock baja; anular desde Caja lo restaura', async ({
  page,
}) => {
  const PRODUCT = 'Guantes de entrenamiento';
  await login(page, 'owner@demo.com');
  await ensureCashOpen(page);

  const stockBefore = await stockOf(page, PRODUCT);

  // Vender una unidad del producto.
  await page.getByRole('button', { name: 'Vender' }).click();
  const sellDialog = page.getByRole('dialog');
  await expect(sellDialog.getByRole('heading', { name: 'Vender productos' })).toBeVisible();
  await sellDialog.getByRole('button', { name: `Agregar uno de ${PRODUCT}` }).click();
  await sellDialog.getByRole('button', { name: 'Continuar' }).click();
  await sellDialog.getByRole('button', { name: 'Confirmar venta' }).click();

  // Recibo de la venta.
  const receiptDialog = page.getByRole('dialog');
  await expect(receiptDialog.getByRole('heading', { name: 'Recibo de venta' })).toBeVisible();
  await expect(receiptDialog.getByText(PRODUCT)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(receiptDialog).toBeHidden();

  // El stock bajó en una unidad.
  expect(await stockOf(page, PRODUCT)).toBe(stockBefore - 1);

  // Anular la venta desde Caja: la fila más reciente es esta venta (kind=PRODUCT).
  await page.goto('/cash');
  await page.getByRole('button', { name: 'Anular' }).first().click();
  const voidDialog = page.getByRole('dialog');
  await expect(voidDialog.getByRole('heading', { name: 'Anular venta' })).toBeVisible();
  await voidDialog.getByLabel('Motivo de la anulación').fill('Prueba E2E: devolución');
  await voidDialog.getByRole('button', { name: 'Anular venta' }).click();

  await expect(page.getByText('Venta anulada.')).toBeVisible();

  // El stock se restauró al valor inicial.
  expect(await stockOf(page, PRODUCT)).toBe(stockBefore);
});
