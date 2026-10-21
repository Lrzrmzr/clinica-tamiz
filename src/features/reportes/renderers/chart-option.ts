import type { EChartsCoreOption } from 'echarts/core';
import type { ChartSpec } from '../engine/types';

export const CHART_COLORS = [
  '#0f766e',
  '#2563eb',
  '#d97706',
  '#7c3aed',
  '#dc2626',
  '#0891b2',
  '#65a30d',
  '#db2777',
  '#475569',
];

const FONT_SIZE = 11;
/** Ancho aproximado de un carácter a FONT_SIZE (sin DOM: sirve también para el PDF). */
const CHAR_W = 6.3;
const LEGEND_ROW_H = 22;
const textWidth = (s: string) => s.length * CHAR_W;
/**
 * Sin contorno en las etiquetas: ECharts lo dibuja blanco con `paint-order`,
 * que el PDF ignora, y el contorno tapa el número.
 */
const NO_TEXT_BORDER = { textBorderWidth: 0, textBorderColor: 'transparent' };

export interface ChartLayoutOptions {
  animation?: boolean;
  /** Ancho real en px de la gráfica; con él se acomodan leyenda y etiquetas. */
  width?: number;
}

function hasLegend(spec: ChartSpec): boolean {
  return spec.type === 'pie' || spec.series.length > 1;
}

function legendNames(spec: ChartSpec): string[] {
  return spec.type === 'pie' ? spec.categories : spec.series.map((s) => s.name);
}

/** Alto que ocupa la leyenda (abajo, sin scroll para que en el PDF se vea completa). */
export function legendHeight(spec: ChartSpec, width: number): number {
  if (!hasLegend(spec)) return 0;
  const avail = width - 16;
  let rows = 1;
  let x = 0;
  for (const name of legendNames(spec)) {
    const w = 18 + 5 + textWidth(name) + 12;
    if (x > 0 && x + w > avail) {
      rows++;
      x = 0;
    }
    x += w;
  }
  return rows * LEGEND_ROW_H + 6;
}

/** Ángulo de las etiquetas del eje de categorías en gráficas verticales. */
function labelRotation(spec: ChartSpec, width: number): number {
  const perCat = (width - 50) / Math.max(spec.categories.length, 1);
  const longest = Math.max(0, ...spec.categories.map(textWidth));
  if (longest <= perCat - 6) return 0;
  return longest * 0.7 <= perCat * 2.2 ? 35 : 60;
}

/** Alto recomendado: base + leyenda + espacio para etiquetas rotadas o barras horizontales. */
export function chartHeight(spec: ChartSpec, width: number, base: number): number {
  if (spec.type === 'hbar')
    return Math.max(base, spec.categories.length * 26 + 40) + legendHeight(spec, width);
  let h = base + legendHeight(spec, width);
  if (spec.type !== 'pie' && labelRotation(spec, width) > 0) {
    const longest = Math.min(110, Math.max(0, ...spec.categories.map(textWidth)));
    h += Math.round(longest * Math.sin((labelRotation(spec, width) * Math.PI) / 180));
  }
  return h;
}

/** Traduce un ChartSpec a opciones de ECharts (la misma función sirve para pantalla y PDF). */
export function chartOption(spec: ChartSpec, opts: ChartLayoutOptions = {}): EChartsCoreOption {
  const width = opts.width ?? 600;
  const legendH = legendHeight(spec, width);
  const base = {
    animation: opts.animation ?? true,
    color: CHART_COLORS,
    textStyle: { fontFamily: 'system-ui, Segoe UI, Roboto, sans-serif', fontSize: FONT_SIZE },
    tooltip: { trigger: spec.type === 'pie' ? 'item' : 'axis', confine: true },
    legend: hasLegend(spec)
      ? {
          bottom: 0,
          left: 'center',
          width: width - 16,
          itemWidth: 18,
          itemHeight: 10,
          itemGap: 12,
          textStyle: { fontSize: FONT_SIZE },
        }
      : undefined,
  };
  if (spec.type === 'pie') {
    const many = spec.categories.length > 6 || width < 360;
    return {
      ...base,
      series: [
        {
          type: 'pie',
          radius: many ? ['30%', '58%'] : ['35%', '65%'],
          // La caja del pie termina donde empieza la leyenda.
          top: 0,
          bottom: legendH,
          avoidLabelOverlap: true,
          label: { formatter: many ? '{c}' : '{b}: {c}', fontSize: FONT_SIZE, ...NO_TEXT_BORDER },
          labelLine: { length: 8, length2: 6 },
          data: spec.categories.map((name, i) => ({ name, value: spec.series[0]?.data[i] ?? 0 })),
        },
      ],
    };
  }
  const horizontal = spec.type === 'hbar';
  const rotate = horizontal ? 0 : labelRotation(spec, width);
  const perCat = (width - 50) / Math.max(spec.categories.length, 1);
  const category = {
    type: 'category',
    data: spec.categories,
    axisLabel: {
      interval: 0,
      rotate,
      width: horizontal ? Math.min(140, width * 0.35) : rotate ? 110 : Math.max(perCat - 4, 30),
      overflow: 'truncate',
      fontSize: FONT_SIZE,
    },
  };
  const value = { type: 'value', minInterval: 1, axisLabel: { fontSize: FONT_SIZE } };
  const singleSeries = spec.series.length === 1;
  // Las etiquetas rotadas se extienden hacia la izquierda de su marca; containLabel no lo cubre.
  const firstLabel = Math.min(110, textWidth(spec.categories[0] ?? ''));
  const rotatedOverhang = rotate ? firstLabel * Math.cos((rotate * Math.PI) / 180) - perCat / 2 : 0;
  return {
    ...base,
    grid: {
      left: Math.max(8, Math.round(rotatedOverhang)),
      right: horizontal ? 36 : 16,
      top: singleSeries ? 20 : 12,
      bottom: legendH + 6,
      containLabel: true,
    },
    xAxis: horizontal ? value : category,
    yAxis: horizontal ? { ...category, inverse: true } : value,
    series: spec.series.map((s) => ({
      name: s.name,
      type: spec.type === 'line' ? 'line' : 'bar',
      stack: spec.type === 'stacked' ? 'total' : undefined,
      data: s.data,
      symbolSize: spec.type === 'line' ? 5 : undefined,
      label: {
        show: spec.type !== 'stacked' && singleSeries,
        position: horizontal ? 'right' : 'top',
        fontSize: FONT_SIZE,
        color: '#334155',
        ...NO_TEXT_BORDER,
      },
      smooth: false,
    })),
  };
}
