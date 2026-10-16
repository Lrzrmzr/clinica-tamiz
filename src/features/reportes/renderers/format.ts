import type { CellValue, ReportColumn } from '../engine/types';

const nf = new Intl.NumberFormat('es-MX');

/** Formato de celda común a pantalla y PDF. */
export function formatCell(value: CellValue, col: ReportColumn): string {
  if (value === null || value === undefined || value === '') return col.format === 'pct' ? '—' : '';
  if (typeof value === 'string') return value;
  switch (col.format) {
    case 'pct':
      return `${value.toFixed(1)} %`;
    case 'delta':
      return value > 0 ? `+${nf.format(value)}` : nf.format(value);
    default:
      return nf.format(value);
  }
}

export function formatDelta(delta: number | null | undefined): string | null {
  if (delta === null || delta === undefined) return null;
  return `${delta > 0 ? '▲' : delta < 0 ? '▼' : '='} ${Math.abs(delta).toFixed(1)} %`;
}
