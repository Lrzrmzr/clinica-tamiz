import { lastDayOfMonth, today, type IsoMonth } from '@/core/utils/dates';
import { weekOf, weeksOfIsoMonth, type WeekOptions } from '@/core/utils/weeks';

export interface MonthWeek {
  month: IsoMonth;
  /** 0 = mes completo */
  week: number;
}

export interface Range {
  desde: string;
  hasta: string;
}

/** Opciones de semana a partir de los parámetros (§4). */
export function weekOptionsFrom(settings: Record<string, string> | undefined): WeekOptions {
  return {
    weekStart: Number(settings?.['semana.inicio'] ?? 6),
    mergeShortFinal: Number(settings?.['semana.unir_final_corta'] ?? 0),
  };
}

export function currentMonthWeek(opts: WeekOptions): MonthWeek {
  const w = weekOf(today(), opts);
  return { month: w.month, week: w.index };
}

export function rangeOf(v: MonthWeek, opts: WeekOptions): Range {
  if (!v.week) return { desde: `${v.month}-01`, hasta: lastDayOfMonth(v.month) };
  const w = weeksOfIsoMonth(v.month, opts).find((x) => x.index === v.week);
  return w ? { desde: w.from, hasta: w.to } : { desde: `${v.month}-01`, hasta: lastDayOfMonth(v.month) };
}
