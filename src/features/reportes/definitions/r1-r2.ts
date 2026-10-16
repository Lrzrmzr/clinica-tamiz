import { addMonths, lastDayOfMonth, monthOf } from '@/core/utils/dates';
import { weeksOfIsoMonth } from '@/core/utils/weeks';
import { loadFacts } from '../engine/facts';
import type { ReportDefinition } from '../engine/registry';
import { chartFromTable, deltaPct, dimTable, estudiosTable, kpis } from '../engine/sections';
import type { ReportSection } from '../engine/types';

/** R1 · Resumen semanal (§6.2). Sirve para cualquier rango; el selector propone una semana. */
export const r1Semanal: ReportDefinition = {
  id: 'r1',
  nombre: 'Resumen semanal',
  descripcion: 'Totales por género, edad, paquete, estudio, metabólico, institución y medio',
  periodo: 'semana',
  async build({ db, weekOptions }, p) {
    const facts = await loadFacts(db, p.desde, p.hasta, p.filtros);
    const k = kpis(facts);
    const ctx = { weekOptions };
    const paquete = dimTable(facts, 'paquete', ctx);
    const medio = dimTable(facts, 'medio', ctx);
    const sections: ReportSection[] = [
      {
        kind: 'kpis',
        items: [
          { label: 'Atenciones', value: k.atenciones },
          { label: 'Estudios realizados', value: k.estudios },
          { label: 'Pendientes generados', value: k.pendientes },
        ],
      },
      chartFromTable(paquete, 'bar', 'Atenciones por paquete'),
      chartFromTable(medio, 'pie', 'Medio de referencia'),
      paquete,
      medio,
      estudiosTable(facts),
      dimTable(facts, 'metabolico', ctx, { title: 'Tamiz metabólico' }),
      dimTable(facts, 'genero', ctx),
      dimTable(facts, 'rangoEdad', ctx),
      dimTable(facts, 'institucion', ctx),
      dimTable(facts, 'pediatra', ctx, { title: 'Pediatras (top 10)', ranking: true, limit: 10 }),
    ];
    return { title: 'Reporte semanal', subtitle: p.periodoLabel, orientation: 'portrait', sections };
  },
};

/** R2 · Resumen mensual con una columna por semana y comparación contra el mes anterior. */
export const r2Mensual: ReportDefinition = {
  id: 'r2',
  nombre: 'Resumen mensual',
  descripcion: 'Desglose por semana y comparación contra el mes anterior',
  periodo: 'mes',
  async build({ db, weekOptions }, p) {
    const month = monthOf(p.desde);
    const prev = addMonths(month, -1);
    const [facts, prevFacts] = await Promise.all([
      loadFacts(db, `${month}-01`, lastDayOfMonth(month), p.filtros),
      loadFacts(db, `${prev}-01`, lastDayOfMonth(prev), p.filtros),
    ]);
    const k = kpis(facts);
    const kp = kpis(prevFacts);
    const ctx = { weekOptions };
    const byWeek = (dim: Parameters<typeof dimTable>[1], title?: string) =>
      dimTable(facts, dim, ctx, { cols: 'semana', title });

    const weeks = weeksOfIsoMonth(month, weekOptions);
    const perWeek = weeks.map((w) => facts.filter((f) => f.fecha >= w.from && f.fecha <= w.to).length);
    const sections: ReportSection[] = [
      {
        kind: 'kpis',
        items: [
          { label: 'Atenciones', value: k.atenciones, delta: deltaPct(k.atenciones, kp.atenciones) },
          { label: 'Estudios realizados', value: k.estudios, delta: deltaPct(k.estudios, kp.estudios) },
          {
            label: 'Pendientes generados',
            value: k.pendientes,
            delta: deltaPct(k.pendientes, kp.pendientes),
          },
        ],
      },
      {
        kind: 'chart',
        title: 'Atenciones por semana',
        spec: {
          type: 'line',
          categories: weeks.map((w) => `S${w.index}`),
          series: [{ name: 'Atenciones', data: perWeek }],
        },
      },
      {
        kind: 'table',
        title: 'Comparación contra el mes anterior',
        columns: [
          { key: 'label', label: 'Indicador' },
          { key: 'actual', label: 'Este mes', align: 'right', format: 'int' },
          { key: 'anterior', label: 'Mes anterior', align: 'right', format: 'int' },
          { key: 'delta', label: 'Δ', align: 'right', format: 'delta' },
          { key: 'pct', label: 'Δ %', align: 'right', format: 'pct' },
        ],
        rows: (
          [
            ['Atenciones', k.atenciones, kp.atenciones],
            ['Estudios realizados', k.estudios, kp.estudios],
            ['Pendientes generados', k.pendientes, kp.pendientes],
          ] as const
        ).map(([label, a, b]) => ({ label, actual: a, anterior: b, delta: a - b, pct: deltaPct(a, b) })),
      },
      byWeek('paquete'),
      byWeek('medio'),
      byWeek('estudio', 'Estudios incluidos por semana'),
      byWeek('metabolico', 'Tamiz metabólico'),
      byWeek('genero'),
      byWeek('rangoEdad'),
      byWeek('institucion'),
    ];
    return { title: 'Reporte mensual', subtitle: p.periodoLabel, orientation: 'landscape', sections };
  },
};
