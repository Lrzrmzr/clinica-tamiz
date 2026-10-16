import * as XLSX from 'xlsx';
import type { ReportDocument, ReportSection } from '../engine/types';

type Table = Extract<ReportSection, { kind: 'table' }>;

const tables = (doc: ReportDocument): Table[] => doc.sections.filter((s): s is Table => s.kind === 'table');

function aoa(t: Table): (string | number | null)[][] {
  const rows = [...t.rows, ...(t.totals ? [t.totals] : [])];
  return [t.columns.map((c) => c.label), ...rows.map((r) => t.columns.map((c) => r[c.key] ?? null))];
}

/** Marca de orden de bytes: Excel la necesita para leer acentos en CSV UTF-8. */
const BOM = String.fromCharCode(0xfeff);

/** Excel del reporte: una hoja por tabla (§6.6, renderizador xlsx). */
export function reportToXlsx(doc: ReportDocument): Uint8Array {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const t of tables(doc)) {
    // Nombres de hoja: máximo 31 caracteres, sin []:*?/\ y únicos.
    let name =
      t.title
        .replace(/[[\]:*?/\\]/g, ' ')
        .slice(0, 28)
        .trim() || 'Tabla';
    for (let i = 2; used.has(name); i++) name = `${name.slice(0, 26)} ${i}`;
    used.add(name);
    const ws = XLSX.utils.aoa_to_sheet([[`${doc.title} · ${doc.subtitle}`], [], ...aoa(t)]);
    ws['!cols'] = t.columns.map((_, i) => ({ wch: i === 0 ? 34 : 10 }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  if (!wb.SheetNames.length)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[doc.title], ['Sin tablas']]), 'Reporte');
  return new Uint8Array(
    XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer,
  );
}

function csvCell(v: string | number | null): string {
  if (v === null) return '';
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV para análisis externo: las tablas una tras otra, con su título. BOM para que Excel lea acentos. */
export function reportToCsv(doc: ReportDocument): string {
  const blocks = tables(doc).map((t) =>
    [csvCell(t.title), ...aoa(t).map((r) => r.map(csvCell).join(','))].join('\r\n'),
  );
  return `${BOM}${blocks.join('\r\n\r\n')}\r\n`;
}

/** CSV plano de filas (listado detallado). */
export function rowsToCsv(header: string[], rows: (string | number | null)[][]): string {
  return `${BOM}${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
