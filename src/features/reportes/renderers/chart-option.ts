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

/** Traduce un ChartSpec a opciones de ECharts (la misma función sirve para pantalla y PDF). */
export function chartOption(spec: ChartSpec, opts: { animation?: boolean } = {}): EChartsCoreOption {
  const base = {
    animation: opts.animation ?? true,
    color: CHART_COLORS,
    textStyle: { fontFamily: 'system-ui, Segoe UI, Roboto, sans-serif' },
    tooltip: { trigger: spec.type === 'pie' ? 'item' : 'axis' },
  };
  if (spec.type === 'pie') {
    return {
      ...base,
      legend: { bottom: 0, type: 'scroll' },
      series: [
        {
          type: 'pie',
          radius: ['35%', '65%'],
          top: -20,
          label: { formatter: '{b}: {c}' },
          data: spec.categories.map((name, i) => ({ name, value: spec.series[0]?.data[i] ?? 0 })),
        },
      ],
    };
  }
  const horizontal = spec.type === 'hbar';
  const category = {
    type: 'category',
    data: spec.categories,
    axisLabel: { interval: 0, width: horizontal ? 140 : 80, overflow: 'truncate' },
  };
  const value = { type: 'value', minInterval: 1 };
  return {
    ...base,
    legend: spec.series.length > 1 ? { top: 0 } : undefined,
    grid: {
      left: horizontal ? 150 : 40,
      right: 20,
      top: spec.series.length > 1 ? 30 : 15,
      bottom: 30,
      containLabel: !horizontal,
    },
    xAxis: horizontal ? value : category,
    yAxis: horizontal ? { ...category, inverse: true } : value,
    series: spec.series.map((s) => ({
      name: s.name,
      type: spec.type === 'line' ? 'line' : 'bar',
      stack: spec.type === 'stacked' ? 'total' : undefined,
      data: s.data,
      label: {
        show: spec.type !== 'stacked' && spec.series.length === 1,
        position: horizontal ? 'right' : 'top',
      },
      smooth: spec.type === 'line',
    })),
  };
}
