import { clock } from './clock';

/** Fecha de calendario local 'YYYY-MM-DD' (nunca UTC: evita corrimientos de día, §3.3). */
export type IsoDate = string;
/** Mes 'YYYY-MM'. */
export type IsoMonth = string;

export const pad = (n: number): string => String(n).padStart(2, '0');

export const isoDate = (y: number, m: number, d: number): IsoDate => `${y}-${pad(m)}-${pad(d)}`;

export function toIsoDate(date: Date): IsoDate {
  return isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function today(): IsoDate {
  return toIsoDate(clock.now());
}

export function parseIsoDate(value: IsoDate): Date {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toIsoDate(parseIsoDate(value)) === value;
}

export function addDays(value: IsoDate, days: number): IsoDate {
  const d = parseIsoDate(value);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Días transcurridos de `from` a `to` (enteros, puede ser negativo). */
export function diffDays(from: IsoDate, to: IsoDate): number {
  const ms = parseIsoDate(to).getTime() - parseIsoDate(from).getTime();
  return Math.round(ms / 86_400_000);
}

export const monthOf = (value: IsoDate): IsoMonth => value.slice(0, 7);

export function splitMonth(month: IsoMonth): { year: number; month: number } {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return { year, month: m };
}

export function addMonths(month: IsoMonth, delta: number): IsoMonth {
  const { year, month: m } = splitMonth(month);
  const d = new Date(year, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function lastDayOfMonth(month: IsoMonth): IsoDate {
  const { year, month: m } = splitMonth(month);
  return isoDate(year, m, new Date(year, m, 0).getDate());
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** "Octubre 2026" */
export function formatMonth(month: IsoMonth): string {
  const { year, month: m } = splitMonth(month);
  const name = MESES[m - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${year}`;
}

/** "Oct-26" (ejes de gráficas) */
export function formatMonthShort(month: IsoMonth): string {
  const { year, month: m } = splitMonth(month);
  const name = MESES_CORTOS[m - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)}-${String(year).slice(2)}`;
}

/** "15/10/2026" */
export function formatDate(value: IsoDate): string {
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

/** "3 oct" */
export function formatDayShort(value: IsoDate): string {
  const d = parseIsoDate(value);
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

/** "3 al 9 de oct 2026" o "28 sep al 2 oct 2026" */
export function formatRange(from: IsoDate, to: IsoDate): string {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  if (from === to) return `${b.getDate()} de ${MESES_CORTOS[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()} al ${b.getDate()} de ${MESES_CORTOS[b.getMonth()]} ${b.getFullYear()}`;
  }
  return `${formatDayShort(from)} al ${formatDayShort(to)} ${b.getFullYear()}`;
}

/** "15/10/2026 17:40" en hora local. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
