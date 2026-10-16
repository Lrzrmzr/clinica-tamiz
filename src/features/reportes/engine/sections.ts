import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import { crossTab, crossTabToTable, sortByTotal } from './aggregate';
import { DIMENSIONS, type DimContext, type DimensionKey } from './dimensions';
import type { Fact, FactEstudio } from './facts';
import type { ChartSpec, ReportSection, Row } from './types';

/** El estudio se hizo en la visita (no es un pendiente completado después). */
export const enVisita = (e: FactEstudio) => e.estado === 'realizado' && !e.fechaRealizado;
/** Quedó pendiente en la visita (siga pendiente, se haya completado o cancelado). */
export const quedoPendiente = (e: FactEstudio) => !enVisita(e);

export function kpis(facts: Fact[]) {
  const estudios = facts.flatMap((f) => f.estudios);
  return {
    atenciones: facts.length,
    estudios: estudios.filter(enVisita).length,
    pendientes: estudios.filter(quedoPendiente).length,
  };
}

export function deltaPct(actual: number, anterior: number): number | null {
  return anterior ? Math.round(((actual - anterior) / anterior) * 1000) / 10 : null;
}

/** Tabla de una dimensión, opcionalmente desglosada por columnas (p. ej. semana). */
export function dimTable(
  facts: Fact[],
  dim: DimensionKey,
  ctx: DimContext,
  opts: { cols?: DimensionKey; title?: string; limit?: number; ranking?: boolean; withPct?: boolean } = {},
): Extract<ReportSection, { kind: 'table' }> {
  let ct = crossTab(facts, dim, opts.cols ?? null, 'atenciones', ctx);
  if (opts.ranking) ct = sortByTotal(ct);
  const t = crossTabToTable(ct, DIMENSIONS[dim].label, {
    withPct: opts.withPct ?? !opts.cols,
    limit: opts.limit,
  });
  return {
    kind: 'table',
    title: opts.title ?? `Por ${DIMENSIONS[dim].label.toLowerCase()}`,
    ...t,
    compact: !opts.cols,
  };
}

/** Estudios: incluidos, realizados en la visita, quedaron pendientes. */
export function estudiosTable(facts: Fact[]): Extract<ReportSection, { kind: 'table' }> {
  const map = new Map<
    string,
    { label: string; order: number; incluidos: number; visita: number; pendientes: number }
  >();
  for (const e of facts.flatMap((f) => f.estudios)) {
    const r = map.get(e.code) ?? { label: e.label, order: e.order, incluidos: 0, visita: 0, pendientes: 0 };
    r.incluidos++;
    if (enVisita(e)) r.visita++;
    else r.pendientes++;
    map.set(e.code, r);
  }
  const rows: Row[] = [...map.values()]
    .sort((a, b) => a.order - b.order)
    .map((r) => ({ label: r.label, incluidos: r.incluidos, visita: r.visita, pendientes: r.pendientes }));
  const sum = (k: 'incluidos' | 'visita' | 'pendientes') => rows.reduce((s, r) => s + Number(r[k]), 0);
  return {
    kind: 'table',
    title: 'Por estudio',
    columns: [
      { key: 'label', label: 'Estudio' },
      { key: 'incluidos', label: 'Incluidos', align: 'right', format: 'int' },
      { key: 'visita', label: 'En la visita', align: 'right', format: 'int' },
      { key: 'pendientes', label: 'Quedaron pend.', align: 'right', format: 'int' },
    ],
    rows,
    totals: {
      label: 'Total',
      incluidos: sum('incluidos'),
      visita: sum('visita'),
      pendientes: sum('pendientes'),
    },
    compact: true,
  };
}

/** Gráfica a partir de una tabla de una sola dimensión. */
export function chartFromTable(
  table: Extract<ReportSection, { kind: 'table' }>,
  type: ChartSpec['type'],
  title: string,
  valueKey = 'total',
): ReportSection {
  return {
    kind: 'chart',
    title,
    spec: {
      type,
      categories: table.rows.map((r) => String(r.label)),
      series: [{ name: 'Atenciones', data: table.rows.map((r) => Number(r[valueKey] ?? 0)) }],
    },
  };
}

export const tieneMetabolico = (f: Fact) => f.estudios.some((e) => e.grupo === GRUPO_METABOLICO);
