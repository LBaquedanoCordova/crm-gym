import {
  buildSaleLines,
  InventoryRuleError,
  isLowStock,
  resolveAdjustedStock,
  saleTotal,
  type ProductInfo,
} from './inventory-rules.js';

const product = (overrides: Partial<ProductInfo> = {}): ProductInfo => ({
  id: 'p1',
  name: 'Agua 625ml',
  price: 2.5,
  stock: 10,
  isActive: true,
  ...overrides,
});

const catalog = (...products: ProductInfo[]): Map<string, ProductInfo> =>
  new Map(products.map((p) => [p.id, p]));

describe('isLowStock', () => {
  it('es true cuando el stock está en o por debajo del umbral', () => {
    expect(isLowStock(5, 5)).toBe(true);
    expect(isLowStock(3, 5)).toBe(true);
    expect(isLowStock(6, 5)).toBe(false);
  });
});

describe('buildSaleLines', () => {
  it('resuelve líneas con snapshot de nombre y precio y calcula el subtotal', () => {
    const lines = buildSaleLines(
      [{ productId: 'p1', quantity: 3 }],
      catalog(product({ price: 2.5 })),
    );
    expect(lines).toEqual([
      { productId: 'p1', productName: 'Agua 625ml', quantity: 3, unitPrice: 2.5, lineTotal: 7.5 },
    ]);
  });

  it('agrupa ítems repetidos del mismo producto sumando cantidades', () => {
    const lines = buildSaleLines(
      [
        { productId: 'p1', quantity: 2 },
        { productId: 'p1', quantity: 1 },
      ],
      catalog(product({ stock: 10 })),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(3);
  });

  it('rechaza un producto inexistente', () => {
    expect(() => buildSaleLines([{ productId: 'x', quantity: 1 }], catalog(product()))).toThrow(
      InventoryRuleError,
    );
  });

  it('rechaza un producto inactivo', () => {
    try {
      buildSaleLines([{ productId: 'p1', quantity: 1 }], catalog(product({ isActive: false })));
      expect.unreachable();
    } catch (error) {
      expect((error as InventoryRuleError).code).toBe('PRODUCT_INACTIVE');
    }
  });

  it('rechaza cuando el stock es insuficiente (incluso sumando líneas repetidas)', () => {
    try {
      buildSaleLines(
        [
          { productId: 'p1', quantity: 6 },
          { productId: 'p1', quantity: 6 },
        ],
        catalog(product({ stock: 10 })),
      );
      expect.unreachable();
    } catch (error) {
      expect((error as InventoryRuleError).code).toBe('INSUFFICIENT_STOCK');
    }
  });
});

describe('saleTotal', () => {
  it('suma los subtotales de las líneas', () => {
    const lines = buildSaleLines(
      [
        { productId: 'p1', quantity: 2 },
        { productId: 'p2', quantity: 1 },
      ],
      catalog(product({ id: 'p1', price: 2.5 }), product({ id: 'p2', name: 'Barra', price: 5 })),
    );
    expect(saleTotal(lines)).toBe(10);
  });
});

describe('resolveAdjustedStock', () => {
  it('SET fija el valor', () => {
    expect(resolveAdjustedStock('SET', 10, 3)).toBe(3);
  });

  it('ADD suma y resta', () => {
    expect(resolveAdjustedStock('ADD', 10, 5)).toBe(15);
    expect(resolveAdjustedStock('ADD', 10, -4)).toBe(6);
  });

  it('rechaza dejar el stock en negativo', () => {
    expect(() => resolveAdjustedStock('ADD', 2, -5)).toThrow(InventoryRuleError);
    expect(() => resolveAdjustedStock('SET', 2, -1)).toThrow(InventoryRuleError);
  });
});
