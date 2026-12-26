import ExcelJS from 'exceljs';
import type { Sheet } from './report-sheet.js';

/** Renderiza una hoja de reporte a un archivo Excel (.xlsx) en memoria. */
export async function renderXlsx(sheet: Sheet): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  // El nombre de hoja de Excel admite máx. 31 caracteres.
  const worksheet = workbook.addWorksheet(sheet.title.slice(0, 31));

  worksheet.columns = sheet.columns.map((c) => ({ header: c.header, key: c.key, width: 22 }));
  worksheet.getRow(1).font = { bold: true };
  for (const row of sheet.rows) worksheet.addRow(row);

  if (sheet.summary.length > 0) {
    worksheet.addRow({});
    const [labelKey, valueKey] = [sheet.columns[0]?.key ?? 'metric', sheet.columns[1]?.key];
    for (const item of sheet.summary) {
      const row: Record<string, string | number> = { [labelKey]: item.label };
      if (valueKey) row[valueKey] = item.value;
      worksheet.addRow(row);
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

/** Renderiza una hoja de reporte a CSV (UTF-8, campos entrecomillados). */
export function renderCsv(sheet: Sheet): Buffer {
  const escape = (value: string | number): string => {
    const text = String(value ?? '');
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines: string[] = [];
  lines.push(sheet.columns.map((c) => escape(c.header)).join(','));
  for (const row of sheet.rows) {
    lines.push(sheet.columns.map((c) => escape(row[c.key] ?? '')).join(','));
  }
  if (sheet.summary.length > 0) {
    lines.push('');
    for (const item of sheet.summary) lines.push(`${escape(item.label)},${escape(item.value)}`);
  }
  // BOM para que Excel abra el UTF-8 con acentos correctamente.
  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}
