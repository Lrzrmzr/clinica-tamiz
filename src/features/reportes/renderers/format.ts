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

/**
 * Cambio porcentual: "▲ 35.4 %" en pantalla. Con `signos`, "+35.4 %" / "-35.4 %"
 * (para el PDF: su fuente no incluye ▲ ▼ y saldrían como un cuadro vacío).
 */
export function formatDelta(delta: number | null | undefined, { signos = false } = {}): string | null {
  if (delta === null || delta === undefined) return null;
  const n = `${Math.abs(delta).toFixed(1)} %`;
  if (signos) return delta > 0 ? `+${n}` : delta < 0 ? `-${n}` : n;
  return `${delta > 0 ? '▲' : delta < 0 ? '▼' : '='} ${n}`;
}
