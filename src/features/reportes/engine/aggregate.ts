import {
  DIMENSIONS,
  metricValue,
  type Bucket,
  type DimContext,
  type DimensionKey,
  type MetricKey,
} from './dimensions';
import type { Fact } from './facts';
import type { ReportColumn, Row } from './types';

export interface CrossTab {
  rows: Bucket[];
  cols: Bucket[];
  /** cells[rowKey][colKey] */
  cells: Map<string, Map<string, number>>;
  rowTotals: Map<string, number>;
  colTotals: Map<string, number>;
  total: number;
}

const TOTAL = '__total__';

/**
 * Tabla cruzada genérica: filas × columnas (opcional) con una métrica. Las
 * dimensiones multivalor (estudio) reparten la atención en varios grupos.
 */
export function crossTab(
  facts: Fact[],
  rowDim: DimensionKey,
  colDim: DimensionKey | null,
  metric: MetricKey,
  ctx: DimContext,
): CrossTab {
  const rows = new Map<string, Bucket>();
  const cols = new Map<string, Bucket>();
  const cells = new Map<string, Map<string, number>>();
  const add = (r: string, c: string, v: number) => {
    const m = cells.get(r) ?? new Map<string, number>();
    m.set(c, (m.get(c) ?? 0) + v);
    cells.set(r, m);
  };

  for (const f of facts) {
    const rv = DIMENSIONS[rowDim].values(f, ctx);
    const cv = colDim ? DIMENSIONS[colDim].values(f, ctx) : [{ key: TOTAL, label: 'Total', order: 0 }];
    const estudioRow = rowDim === 'estudio';
    const estudioCol = colDim === 'estudio';
    for (const r of rv) {
      for (const c of cv) {
        const estudioKey = estudioRow ? r.key : estudioCol ? c.key : undefined;
        const v = metricValue(f, metric, estudioKey);
        if (!v) continue;
        rows.set(r.key, r);
        cols.set(c.key, c);
        add(r.key, c.key, v);
      }
    }
  }

  const sortBuckets = (m: Map<string, Bucket>) =>
    [...m.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'));
  const rowTotals = new Map<string, number>();
  const colTotals = new Map<string, number>();
  let total = 0;
  for (const [r, m] of cells) {
    for (const [c, v] of m) {
      rowTotals.set(r, (rowTotals.get(r) ?? 0) + v);
      colTotals.set(c, (colTotals.get(c) ?? 0) + v);
      total += v;
    }
  }
  return { rows: sortBuckets(rows), cols: sortBuckets(cols), cells, rowTotals, colTotals, total };
}

/** Ordena filas por total descendente (rankings). */
export function sortByTotal(ct: CrossTab): CrossTab {
  return {
    ...ct,
    rows: [...ct.rows].sort((a, b) => (ct.rowTotals.get(b.key) ?? 0) - (ct.rowTotals.get(a.key) ?? 0)),
  };
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

/** Convierte una tabla cruzada en columnas/filas de ReportDocument. */
export function crossTabToTable(
  ct: CrossTab,
  rowLabel: string,
  opts: { withPct?: boolean; limit?: number; colLabels?: Map<string, string> } = {},
): { columns: ReportColumn[]; rows: Row[]; totals: Row } {
  const single = ct.cols.length === 1 && ct.cols[0]!.key === TOTAL;
  const columns: ReportColumn[] = [{ key: 'label', label: rowLabel }];
  if (!single) {
    for (const c of ct.cols)
      columns.push({
        key: c.key,
        label: opts.colLabels?.get(c.key) ?? c.label,
        align: 'right',
        format: 'int',
      });
  }
  columns.push({ key: 'total', label: 'Total', align: 'right', format: 'int' });
  if (opts.withPct) columns.push({ key: 'pct', label: '%', align: 'right', format: 'pct' });

  const rowList = opts.limit ? ct.rows.slice(0, opts.limit) : ct.rows;
  const rows: Row[] = rowList.map((r) => {
    const row: Row = { label: r.label };
    if (!single) for (const c of ct.cols) row[c.key] = ct.cells.get(r.key)?.get(c.key) ?? 0;
    const t = ct.rowTotals.get(r.key) ?? 0;
    row.total = t;
    if (opts.withPct) row.pct = pct(t, ct.total);
    return row;
  });
  const totals: Row = { label: 'Total' };
  if (!single) for (const c of ct.cols) totals[c.key] = ct.colTotals.get(c.key) ?? 0;
  totals.total = ct.total;
  if (opts.withPct) totals.pct = ct.total ? 100 : 0;
  return { columns, rows, totals };
}

export { pct };
