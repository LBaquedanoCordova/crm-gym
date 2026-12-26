import { isLowStock } from '@crm-gym/shared';
import type {
  Client,
  Payment,
  PaymentMethod,
  Product,
  ProductSale,
  ProductSaleItem,
  User,
} from '../prisma/client.js';

/** Producto expuesto a la UI (Decimal→number, con bandera de stock bajo derivada). */
export interface ProductView {
  id: string;
  name: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
  lowStock: boolean;
  isActive: boolean;
  createdAt: Date;
}

export function toProductView(product: Product): ProductView {
  return {
    id: product.id,
    name: product.name,
    price: Number(product.price),
    stock: product.stock,
    lowStockThreshold: product.lowStockThreshold,
    lowStock: isLowStock(product.stock, product.lowStockThreshold),
    isActive: product.isActive,
    createdAt: product.createdAt,
  };
}

// --- Venta de productos ----------------------------------------------------
export interface SaleItemView {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export function toSaleItemView(item: ProductSaleItem): SaleItemView {
  return {
    productId: item.productId,
    productName: item.productName,
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
    lineTotal: Number(item.lineTotal),
  };
}

export type ProductSaleWithItems = ProductSale & { items: ProductSaleItem[] };

export interface SaleView {
  id: string;
  paymentId: string;
  total: number;
  createdAt: Date;
  items: SaleItemView[];
}

export function toSaleView(sale: ProductSaleWithItems): SaleView {
  const items = sale.items.map(toSaleItemView);
  return {
    id: sale.id,
    paymentId: sale.paymentId,
    total: items.reduce((sum, i) => sum + i.lineTotal, 0),
    createdAt: sale.createdAt,
    items,
  };
}

// --- Recibo de venta (resultado del cobro en caja) -------------------------

/** Pago de una venta con las relaciones necesarias para el recibo. */
export type PaymentSaleReceipt = Payment & {
  client: Pick<Client, 'firstName' | 'lastName'> | null;
  collectedBy: Pick<User, 'firstName' | 'lastName'> | null;
  productSale: ProductSaleWithItems | null;
  invoice: { id: string } | null;
};

export interface SaleReceiptView {
  saleId: string | null;
  paymentId: string;
  receiptNumber: number;
  total: number;
  method: PaymentMethod;
  createdAt: Date;
  clientName: string | null;
  collectedByName: string | null;
  items: SaleItemView[];
  /** Si se encoló una boleta electrónica (Billing activo + cliente con documento). */
  invoiceQueued: boolean;
}

function personName(p: { firstName: string; lastName: string } | null): string | null {
  return p ? `${p.firstName} ${p.lastName}` : null;
}

export function toSaleReceiptView(payment: PaymentSaleReceipt): SaleReceiptView {
  const items = (payment.productSale?.items ?? []).map(toSaleItemView);
  return {
    saleId: payment.productSale?.id ?? null,
    paymentId: payment.id,
    receiptNumber: payment.receiptNumber,
    total: Number(payment.amount),
    method: payment.method,
    createdAt: payment.createdAt,
    clientName: personName(payment.client),
    collectedByName: personName(payment.collectedBy),
    items,
    invoiceQueued: payment.invoice !== null,
  };
}
