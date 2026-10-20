import { addMonths, formatDate, formatMonthShort, lastDayOfMonth, monthOf } from '@/core/utils/dates';
import { normalizeText } from '@/core/utils/normalize';
import { listPendientes } from '@/features/pendientes/pendientes.service';
import { crossTab, crossTabToTable, sortByTotal } from '../engine/aggregate';
import { DIMENSIONS, type DimensionKey } from '../engine/dimensions';
import { loadCompletados, loadFacts } from '../engine/facts';
import type { ReportDefinition } from '../engine/registry';
import { chartFromTable, deltaPct, dimTable, enVisita } from '../engine/sections';
import type { ReportSection, Row } from '../engine/types';
import { columnsFor, toExcelRow } from '../export/excel-compat';

/** R3 · Estudios realizados: primera visita vs pendientes completados (§6.2). */
export const r3Estudios: ReportDefinition = {
  id: 'r3',
  nombre: 'Estudios realizados',
  descripcion: 'Conteo por estudio: en la primera visita, pendientes completados, abiertos y cancelados',
  periodo: 'mes',
  async build({ db }, p) {
    const [facts, completados] = await Promise.all([
      loadFacts(db, p.desde, p.hasta, p.filtros),
      loadCompletados(db, p.desde, p.hasta),
    ]);
    const map = new Map<
      string,
      {
        label: string;
        order: number;
        visita: number;
        completados: number;
        abiertos: number;
        cancelados: number;
      }
    >();
    const get = (code: string, label: string, order: number) => {
      const r = map.get(code) ?? { label, order, visita: 0, completados: 0, abiertos: 0, cancelados: 0 };
      map.set(code, r);
      return r;
    };
    for (const e of facts.flatMap((f) => f.estudios)) {
      const r = get(e.code, e.label, e.order);
      if (enVisita(e)) r.visita++;
      else if (e.estado === 'pendiente') r.abiertos++;
      else if (e.estado === 'cancelado') r.cancelados++;
    }
    for (const c of completados) get(c.code, c.label, c.order).completados += c.n;
    const list = [...map.values()].sort((a, b) => a.order - b.order);
    const rows: Row[] = list.map((r) => ({ ...r, total: r.visita + r.completados }));
    const sum = (k: 'visita' | 'completados' | 'abiertos' | 'cancelados' | 'total') =>
      rows.reduce((s, r) => s + Number(r[k]), 0);
    const sections: ReportSection[] = [
      {
        kind: 'kpis',
        items: [
          { label: 'Estudios realizados', value: sum('total') },
          { label: 'Pendientes completados', value: sum('completados') },
          { label: 'Pendientes abiertos', value: sum('abiertos') },
        ],
      },
      {
        kind: 'chart',
        title: 'Estudios realizados',
        spec: {
          type: 'stacked',
          categories: list.map((r) => r.label),
          series: [
            { name: 'Primera visita', data: list.map((r) => r.visita) },
            { name: 'Pendientes completados', data: list.map((r) => r.completados) },
          ],
        },
      },
      {
        kind: 'table',
        title: 'Por estudio',
        columns: [
          { key: 'label', label: 'Estudio' },
          { key: 'visita', label: 'Primera visita', align: 'right', format: 'int' },
          { key: 'completados', label: 'Pend. completados', align: 'right', format: 'int' },
          { key: 'total', label: 'Realizados', align: 'right', format: 'int' },
          { key: 'abiertos', label: 'Pend. abiertos', align: 'right', format: 'int' },
          { key: 'cancelados', label: 'Cancelados', align: 'right', format: 'int' },
        ],
        rows,
        totals: {
          label: 'Total',
          visita: sum('visita'),
          completados: sum('completados'),
          total: sum('total'),
          abiertos: sum('abiertos'),
          cancelados: sum('cancelados'),
        },
      },
    ];
    return { title: 'Estudios realizados', subtitle: p.periodoLabel, orientation: 'portrait', sections };
  },
};

/** R4 · Pediatras referidores: sustituye la "Hoja2" actual. */
export const r4Pediatras: ReportDefinition = {
  id: 'r4',
  nombre: 'Pediatras referidores',
  descripcion: 'Ranking de pediatras por pacientes referidos, con desglose por paquete',
  periodo: 'mes',
  async build({ db, weekOptions }, p) {
    const facts = (await loadFacts(db, p.desde, p.hasta, p.filtros)).filter((f) => f.pediatra);
    const ctx = { weekOptions };
    const ranking = dimTable(facts, 'pediatra', ctx, { title: 'Ranking', ranking: true });
    const top = { ...ranking, rows: ranking.rows.slice(0, 15) };
    const porPaquete = crossTabToTable(
      sortByTotal(crossTab(facts, 'pediatra', 'paquete', 'atenciones', ctx)),
      'Pediatra',
    );
    return {
      title: 'Pediatras referidores',
      subtitle: p.periodoLabel,
      orientation: 'portrait',
      sections: [
        {
          kind: 'kpis',
          items: [
            { label: 'Atenciones referidas por pediatra', value: facts.length },
            { label: 'Pediatras distintos', value: ranking.rows.length },
          ],
        },
        chartFromTable(top, 'hbar', 'Top 15'),
        ranking,
        { kind: 'table', title: 'Paquetes referidos por pediatra', ...porPaquete },
      ],
    };
  },
};

/** R5 · Medios de referencia: distribución y tendencia mensual (marketing). */
export const r5Medios: ReportDefinition = {
  id: 'r5',
  nombre: 'Medios de referencia',
  descripcion: 'Distribución por medio y tendencia de los últimos 6 meses',
  periodo: 'mes',
  async build({ db, weekOptions }, p) {
    const ctx = { weekOptions };
    const endMonth = monthOf(p.hasta);
    const startMonth = addMonths(endMonth, -5);
    const [facts, trendFacts] = await Promise.all([
      loadFacts(db, p.desde, p.hasta, p.filtros),
      loadFacts(db, `${startMonth}-01`, lastDayOfMonth(endMonth), p.filtros),
    ]);
    const dist = dimTable(facts, 'medio', ctx, { ranking: true, title: 'Distribución' });
    const trend = crossTab(trendFacts, 'medio', 'mes', 'atenciones', ctx);
    const months = Array.from({ length: 6 }, (_, i) => addMonths(startMonth, i));
    const otros = new Map<string, { label: string; n: number }>();
    for (const f of facts) {
      if (!f.medioOtro) continue;
      const k = normalizeText(f.medioOtro);
      otros.set(k, { label: f.medioOtro.trim(), n: (otros.get(k)?.n ?? 0) + 1 });
    }
    const sections: ReportSection[] = [
      chartFromTable(dist, 'bar', 'Atenciones por medio'),
      {
        kind: 'chart',
        title: 'Tendencia mensual',
        spec: {
          type: 'line',
          categories: months.map(formatMonthShort),
          series: trend.rows.map((r) => ({
            name: r.label,
            data: months.map((m) => trend.cells.get(r.key)?.get(m) ?? 0),
          })),
        },
      },
      dist,
      { kind: 'table', title: 'Tendencia (6 meses)', ...crossTabToTable(trend, 'Medio') },
    ];
    if (otros.size) {
      sections.push({
        kind: 'table',
        title: 'Textos capturados en "Otro" (candidatos a nuevo medio)',
        columns: [
          { key: 'label', label: 'Texto' },
          { key: 'total', label: 'Veces', align: 'right', format: 'int' },
        ],
        rows: [...otros.values()].sort((a, b) => b.n - a.n).map((o) => ({ label: o.label, total: o.n })),
      });
    }
    return { title: 'Medios de referencia', subtitle: p.periodoLabel, orientation: 'portrait', sections };
  },
};

/** R6 · Perfil sociodemográfico: cruces como mapa de calor. */
export const r6Sociodemografico: ReportDefinition = {
  id: 'r6',
  nombre: 'Perfil sociodemográfico',
  descripcion: 'Edad × escolaridad de la madre, institución × paquete, escolaridad madre vs padre',
  periodo: 'mes',
  async build({ db, weekOptions }, p) {
    const facts = await loadFacts(db, p.desde, p.hasta, p.filtros);
    const ctx = { weekOptions };
    const cruce = (rows: DimensionKey, cols: DimensionKey, title: string): ReportSection => ({
      kind: 'table',
      title,
      heatmap: true,
      ...crossTabToTable(crossTab(facts, rows, cols, 'atenciones', ctx), DIMENSIONS[rows].label),
    });
    return {
      title: 'Perfil sociodemográfico',
      subtitle: p.periodoLabel,
      orientation: 'landscape',
      sections: [
        cruce('madreEdad', 'madreEscolaridad', 'Edad de la madre × escolaridad'),
        cruce('institucion', 'paquete', 'Institución × paquete'),
        cruce('madreEscolaridad', 'padreEscolaridad', 'Escolaridad de la madre vs del padre'),
      ],
    };
  },
};

/** R7 · Pendientes: atenciones con estudios por completar (estado actual, sin periodo). */
export const r7Pendientes: ReportDefinition = {
  id: 'r7',
  nombre: 'Pendientes',
  descripcion: 'Atenciones con estudios pendientes, días transcurridos y contacto',
  periodo: 'ninguno',
  async build({ db }, p) {
    const list = await listPendientes(db);
    return {
      title: 'Estudios pendientes',
      subtitle: p.periodoLabel,
      orientation: 'portrait',
      sections: [
        {
          kind: 'kpis',
          items: [
            { label: 'Atenciones con pendientes', value: list.length },
            { label: 'Estudios pendientes', value: list.reduce((s, x) => s + x.estudios.length, 0) },
          ],
        },
        {
          kind: 'table',
          title: 'Detalle',
          columns: [
            { key: 'folio', label: 'Folio' },
            { key: 'fecha', label: 'Fecha' },
            { key: 'dias', label: 'Días', align: 'right', format: 'int' },
            { key: 'paquete', label: 'Paquete' },
            { key: 'estudios', label: 'Pendientes' },
            { key: 'contacto', label: 'Contacto' },
          ],
          rows: list.map((x) => ({
            folio: String(x.folio),
            fecha: formatDate(x.fecha),
            dias: x.dias,
            paquete: x.paquete,
            estudios: x.estudios.map((e) => e.code).join(', '),
            contacto: x.contacto ?? '',
          })),
        },
      ],
    };
  },
};

/** R8 · Listado detallado con las mismas columnas que el Excel actual. */
export const r8Listado: ReportDefinition = {
  id: 'r8',
  nombre: 'Listado detallado',
  descripcion: 'Todas las atenciones del periodo con las columnas del Excel actual',
  periodo: 'semana',
  async build({ db }, p) {
    const facts = await loadFacts(db, p.desde, p.hasta, p.filtros);
    const opts = { incluirConteo: true, indicadores: 'incluido' as const };
    const cols = columnsFor(opts);
    const rows: Row[] = facts.map((f) => {
      const r = toExcelRow(f, opts);
      return Object.fromEntries(
        cols.map((c) => [
          c,
          c === 'FECHA' ? formatDate(f.fecha) : (r[c as keyof typeof r] as string | number | null),
        ]),
      );
    });
    return {
      title: 'Listado detallado',
      subtitle: p.periodoLabel,
      orientation: 'landscape',
      sections: [
        {
          kind: 'table',
          title: `${facts.length} atenciones`,
          columns: cols.map((c) => ({
            key: c,
            label: c,
            align: [
              'NUMERO',
              'FOLIO',
              'CONTEO',
              'PENDIENTE',
              'FECHA DE CONT',
              'CARDIO',
              'AUDI',
              'VISUAL',
              'CADERA',
            ].includes(c)
              ? 'right'
              : 'left',
          })),
          rows,
        },
      ],
    };
  },
};

/** R9 · Comparativo de dos periodos. */
export const r9Comparativo: ReportDefinition = {
  id: 'r9',
  nombre: 'Comparativo',
  descripcion: 'Dos periodos lado a lado (mes vs mes anterior, semana vs misma semana del mes anterior)',
  periodo: 'comparativo',
  async build({ db, weekOptions }, p) {
    if (!p.comparar) throw new Error('Falta el periodo de comparación');
    const ctx = { weekOptions };
    const [a, b] = await Promise.all([
      loadFacts(db, p.desde, p.hasta, p.filtros),
      loadFacts(db, p.comparar.desde, p.comparar.hasta, p.filtros),
    ]);
    const comparar = (dim: DimensionKey, title: string): Extract<ReportSection, { kind: 'table' }> => {
      const ta = crossTab(a, dim, null, 'atenciones', ctx);
      const tb = crossTab(b, dim, null, 'atenciones', ctx);
      const buckets = new Map([...tb.rows, ...ta.rows].map((r) => [r.key, r]));
      const rows = [...buckets.values()]
        .sort((x, y) => x.order - y.order || x.label.localeCompare(y.label, 'es'))
        .map((r) => {
          const va = ta.rowTotals.get(r.key) ?? 0;
          const vb = tb.rowTotals.get(r.key) ?? 0;
          return { label: r.label, a: va, b: vb, delta: va - vb, pct: deltaPct(va, vb) };
        });
      return {
        kind: 'table',
        title,
        columns: [
          { key: 'label', label: DIMENSIONS[dim].label },
          { key: 'a', label: p.periodoLabel, align: 'right', format: 'int' },
          { key: 'b', label: p.comparar!.periodoLabel, align: 'right', format: 'int' },
          { key: 'delta', label: 'Δ', align: 'right', format: 'delta' },
          { key: 'pct', label: 'Δ %', align: 'right', format: 'pct' },
        ],
        rows,
        totals: {
          label: 'Total',
          a: ta.total,
          b: tb.total,
          delta: ta.total - tb.total,
          pct: deltaPct(ta.total, tb.total),
        },
      };
    };
    const paquete = comparar('paquete', 'Por paquete');
    return {
      title: 'Comparativo',
      subtitle: `${p.periodoLabel} vs ${p.comparar.periodoLabel}`,
      orientation: 'portrait',
      sections: [
        {
          kind: 'kpis',
          items: [
            { label: p.periodoLabel, value: a.length },
            { label: p.comparar.periodoLabel, value: b.length },
          ],
        },
        {
          kind: 'chart',
          title: 'Atenciones por paquete',
          spec: {
            type: 'bar',
            categories: paquete.rows.map((r) => String(r.label)),
            series: [
              { name: p.periodoLabel, data: paquete.rows.map((r) => Number(r.a)) },
              { name: p.comparar.periodoLabel, data: paquete.rows.map((r) => Number(r.b)) },
            ],
          },
        },
        paquete,
        comparar('medio', 'Por medio de referencia'),
        comparar('estudio', 'Por estudio'),
        comparar('institucion', 'Por institución'),
      ],
    };
  },
};
