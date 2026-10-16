import {
  addDays,
  addMonths,
  diffDays,
  formatMonth,
  formatRange,
  lastDayOfMonth,
  monthOf,
  today,
} from '@/core/utils/dates';
import { weekLabel, weekOf, weeksOfIsoMonth, type WeekOptions } from '@/core/utils/weeks';

export type PeriodMode = 'semana' | 'mes' | 'rango';

export interface PeriodState {
  mode: PeriodMode;
  month: string;
  week: number;
  desde: string;
  hasta: string;
}

export function initialPeriod(mode: PeriodMode, opts: WeekOptions): PeriodState {
  const hoy = today();
  const w = weekOf(hoy, opts);
  return { mode, month: monthOf(hoy), week: w.index, desde: addDays(hoy, -30), hasta: hoy };
}

/** Rango y etiqueta legible del periodo elegido. */
export function resolvePeriod(
  v: PeriodState,
  opts: WeekOptions,
): { desde: string; hasta: string; label: string } {
  if (v.mode === 'mes')
    return { desde: `${v.month}-01`, hasta: lastDayOfMonth(v.month), label: formatMonth(v.month) };
  if (v.mode === 'rango') return { desde: v.desde, hasta: v.hasta, label: formatRange(v.desde, v.hasta) };
  const w =
    weeksOfIsoMonth(v.month, opts).find((x) => x.index === v.week) ?? weeksOfIsoMonth(v.month, opts)[0]!;
  return { desde: w.from, hasta: w.to, label: weekLabel(w) };
}

/**
 * Periodo de comparación para R9: mes anterior, la misma semana del mes
 * anterior (o la última si no existe) o el rango inmediato anterior.
 */
export function previousPeriod(
  v: PeriodState,
  opts: WeekOptions,
): { desde: string; hasta: string; label: string } {
  if (v.mode === 'rango') {
    const len = diffDays(v.desde, v.hasta);
    const hasta = addDays(v.desde, -1);
    const desde = addDays(hasta, -len);
    return { desde, hasta, label: formatRange(desde, hasta) };
  }
  const month = addMonths(v.month, -1);
  if (v.mode === 'mes') return resolvePeriod({ ...v, month }, opts);
  const weeks = weeksOfIsoMonth(month, opts);
  return resolvePeriod({ ...v, month, week: Math.min(v.week, weeks.length) }, opts);
}
