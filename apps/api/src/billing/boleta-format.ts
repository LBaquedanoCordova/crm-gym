import { IGV_RATE, type DocumentType } from '@crm-gym/shared';

/**
 * Construcción pura del contenido de una boleta electrónica (Fase 4), sin
 * dependencias de red ni de Prisma, para poder testearla test-first. El OSE concreto
 * recibe este payload (lo traduce a UBL/XML); aquí modelamos los campos SUNAT
 * mínimos de una boleta de venta interna (tipo de comprobante 03).
 *
 * Los precios del catálogo son con IGV incluido (precio de venta al público, Perú),
 * así que la boleta DESGLOSA el total en base gravada + IGV (18%): base = total / 1.18,
 * igv = total − base. Montos redondeados a 2 decimales (soles).
 */
export interface BoletaEmitter {
  ruc: string;
  legalName: string;
}

export interface BoletaCustomer {
  documentType: DocumentType;
  documentNumber: string;
  name: string | null;
}

export interface BoletaLineInput {
  description: string;
  quantity: number;
  /** Precio unitario con IGV incluido. */
  unitPrice: number;
}

export interface BoletaLine extends BoletaLineInput {
  lineTotal: number;
}

export interface BoletaPayload {
  /** Código SUNAT del comprobante: 03 = boleta de venta. */
  documentType: '03';
  series: string;
  number: number;
  issueDate: string;
  currency: 'PEN';
  emitter: BoletaEmitter;
  customer: BoletaCustomer;
  lines: BoletaLine[];
  /** Base gravada (sin IGV). */
  taxableAmount: number;
  igv: number;
  total: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface BuildBoletaInput {
  series: string;
  number: number;
  issueDate: Date;
  emitter: BoletaEmitter;
  customer: BoletaCustomer;
  lines: BoletaLineInput[];
}

/** Arma el payload de la boleta con el desglose de IGV a partir del total con IGV. */
export function buildBoletaPayload(input: BuildBoletaInput): BoletaPayload {
  const lines: BoletaLine[] = input.lines.map((line) => ({
    ...line,
    unitPrice: round2(line.unitPrice),
    lineTotal: round2(line.unitPrice * line.quantity),
  }));
  const total = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const taxableAmount = round2(total / (1 + IGV_RATE));
  const igv = round2(total - taxableAmount);

  return {
    documentType: '03',
    series: input.series,
    number: input.number,
    issueDate: input.issueDate.toISOString().slice(0, 10),
    currency: 'PEN',
    emitter: input.emitter,
    customer: input.customer,
    lines,
    taxableAmount,
    igv,
    total,
  };
}

/** Número de comprobante legible: SERIE-NÚMERO con el número a 8 dígitos (SUNAT). */
export function formatInvoiceNumber(series: string, number: number): string {
  return `${series}-${String(number).padStart(8, '0')}`;
}
