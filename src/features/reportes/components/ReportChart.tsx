import { useEffect, useRef } from 'react';
import type { ChartSpec } from '../engine/types';
import { chartOption } from '../renderers/chart-option';
import { echarts } from '../renderers/echarts-setup';

export function ReportChart({ spec, height = 260 }: { spec: ChartSpec; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: 'svg' });
    chart.setOption(chartOption(spec));
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [spec]);
  const empty = spec.series.every((s) => s.data.every((v) => !v));
  if (empty) return <p className="py-6 text-center text-sm text-slate-400">Sin datos para graficar</p>;
  const h = spec.type === 'hbar' ? Math.max(height, spec.categories.length * 26 + 40) : height;
  return <div ref={ref} style={{ height: h }} className="w-full" />;
}
