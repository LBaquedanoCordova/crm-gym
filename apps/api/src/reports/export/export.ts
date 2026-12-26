import { EXPORT_FORMAT_META, type ExportFormat, type ReportType } from '@crm-gym/shared';
import type { ReportExportView } from '../reports.view.js';
import { renderCsv, renderXlsx } from './excel.js';
import { renderPdf } from './pdf.js';
import { toSheet } from './report-sheet.js';

function ymd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Serializa el reporte `type` (sus datos ya calculados) al `format` pedido y
 * devuelve el archivo en base64 con su nombre y MIME. Entrega por tRPC: el front
 * decodifica base64 y dispara la descarga (mantiene la API 100% tRPC).
 */
export async function buildReportExport(
  type: ReportType,
  format: ExportFormat,
  data: unknown,
  range: { from: Date; to: Date },
): Promise<ReportExportView> {
  const sheet = toSheet(type, data, range);
  const buffer =
    format === 'XLSX'
      ? await renderXlsx(sheet)
      : format === 'CSV'
        ? renderCsv(sheet)
        : await renderPdf(sheet);

  const meta = EXPORT_FORMAT_META[format];
  const filename = `${type.toLowerCase()}_${ymd(range.from)}_${ymd(range.to)}.${meta.extension}`;
  return { filename, mimeType: meta.mimeType, base64: buffer.toString('base64') };
}
