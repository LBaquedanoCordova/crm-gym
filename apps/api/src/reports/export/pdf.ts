import PDFDocument from 'pdfkit';
import type { Sheet } from './report-sheet.js';

/**
 * Renderiza una hoja de reporte a PDF (A4). Tabla simple (encabezado + filas en
 * columnas de ancho uniforme) y bloque de totales. Suficiente para el lanzamiento;
 * un layout más rico es mejora futura.
 */
export function renderPdf(sheet: Sheet): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const colWidth = pageWidth / sheet.columns.length;
    const left = doc.page.margins.left;

    doc.fontSize(16).text(sheet.title);
    doc.moveDown(0.5);

    const writeRow = (values: (string | number)[], bold: boolean): void => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      values.forEach((value, index) => {
        doc.text(String(value ?? ''), left + index * colWidth, y, {
          width: colWidth - 6,
          ellipsis: true,
        });
      });
      doc.moveDown(0.3);
    };

    writeRow(
      sheet.columns.map((c) => c.header),
      true,
    );
    for (const row of sheet.rows) {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 24) doc.addPage();
      writeRow(
        sheet.columns.map((c) => row[c.key] ?? ''),
        false,
      );
    }

    if (sheet.summary.length > 0) {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(11).text('Resumen');
      doc.font('Helvetica').fontSize(10);
      for (const item of sheet.summary) doc.text(`${item.label}: ${item.value}`);
    }

    doc.end();
  });
}
