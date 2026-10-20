import { useEffect, useRef, useState } from 'react';
import type { ChartSpec } from '../engine/types';
import { chartHeight, chartOption } from '../renderers/chart-option';
import { echarts } from '../renderers/echarts-setup';

export function ReportChart({ spec, height = 260 }: { spec: ChartSpec; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const empty = spec.series.every((s) => s.data.every((v) => !v));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [empty]);

  useEffect(() => {
    if (!ref.current || !width) return;
    const chart = echarts.init(ref.current, undefined, { renderer: 'svg' });
    // Leyenda y etiquetas dependen del ancho: se recalculan al cambiar de tamaño.
    chart.setOption(chartOption(spec, { width }));
    return () => chart.dispose();
  }, [spec, width]);

  if (empty) return <p className="py-6 text-center text-sm text-slate-400">Sin datos para graficar</p>;
  return <div ref={ref} style={{ height: chartHeight(spec, width || 360, height) }} className="w-full" />;
}
