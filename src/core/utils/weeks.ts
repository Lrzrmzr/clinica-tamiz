import { formatRange, isoDate, monthOf, splitMonth, type IsoDate, type IsoMonth } from './dates';

export interface ClinicWeek {
  month: IsoMonth;
  /** 1-based dentro del mes. */
  index: number;
  from: IsoDate;
  to: IsoDate;
}

export interface WeekOptions {
  /** Día de inicio de semana: 0 = domingo … 6 = sábado. La clínica usa sábado (6). */
  weekStart?: number;
  /** Si la última semana tiene menos de N días se une con la anterior (0 = nunca). */
  mergeShortFinal?: number;
}

/**
 * Semanas de un mes según la regla de la clínica (§4): la semana 1 empieza el
 * día 1 y termina el día anterior al primer `weekStart`; cada semana pertenece
 * a un solo mes (se corta en fin de mes).
 */
export function weeksOfMonth(year: number, month: number, opts: WeekOptions = {}): ClinicWeek[] {
  const weekStart = opts.weekStart ?? 6;
  const weekEnd = (weekStart + 6) % 7;
  const last = new Date(year, month, 0).getDate();
  const key = `${year}-${String(month).padStart(2, '0')}`;
  const weeks: ClinicWeek[] = [];
  let from = 1;
  for (let d = 1; d <= last; d++) {
    const dow = new Date(year, month - 1, d).getDay();
    if (dow === weekEnd || d === last) {
      weeks.push({
        month: key,
        index: weeks.length + 1,
        from: isoDate(year, month, from),
        to: isoDate(year, month, d),
      });
      from = d + 1;
    }
  }

  const minDays = opts.mergeShortFinal ?? 0;
  if (minDays > 0 && weeks.length > 1) {
    const final = weeks[weeks.length - 1]!;
    const len = Number(final.to.slice(8)) - Number(final.from.slice(8)) + 1;
    if (len < minDays) {
      weeks.pop();
      weeks[weeks.length - 1]!.to = final.to;
    }
  }
  return weeks;
}

export function weeksOfIsoMonth(month: IsoMonth, opts?: WeekOptions): ClinicWeek[] {
  const { year, month: m } = splitMonth(month);
  return weeksOfMonth(year, m, opts);
}

/** Semana de la clínica que contiene la fecha. */
export function weekOf(date: IsoDate, opts?: WeekOptions): ClinicWeek {
  const week = weeksOfIsoMonth(monthOf(date), opts).find((w) => date >= w.from && date <= w.to);
  if (!week) throw new Error(`Fecha fuera de rango: ${date}`);
  return week;
}

/** "Semana 2 · 3 al 9 de oct 2026" */
export function weekLabel(week: ClinicWeek): string {
  return `Semana ${week.index} · ${formatRange(week.from, week.to)}`;
}
