import { weekLabel, weekOf, weeksOfMonth } from './weeks';
import {
  addDays,
  addMonths,
  diffDays,
  formatMonth,
  formatMonthShort,
  formatRange,
  isValidIsoDate,
  lastDayOfMonth,
} from './dates';

const ranges = (y: number, m: number, opts?: Parameters<typeof weeksOfMonth>[2]) =>
  weeksOfMonth(y, m, opts).map((w) => [w.from.slice(8), w.to.slice(8)]);

describe('weeksOfMonth (semana sábado–viernes, §4)', () => {
  it('septiembre 2026 coincide con las hojas actuales', () => {
    // SEPT 1 = mar 1–vie 4; SEPT 2 = 5–11; SEPT 3 = 12–18; SEP 4 mezclaba 19–25 y 26–30
    expect(ranges(2026, 9)).toEqual([
      ['01', '04'],
      ['05', '11'],
      ['12', '18'],
      ['19', '25'],
      ['26', '30'],
    ]);
  });

  it('octubre 2026 coincide con las hojas actuales y tiene semana 6 de un día', () => {
    expect(ranges(2026, 10)).toEqual([
      ['01', '02'],
      ['03', '09'],
      ['10', '16'],
      ['17', '23'],
      ['24', '30'],
      ['31', '31'],
    ]);
  });

  it('une la semana final corta si se configura', () => {
    expect(ranges(2026, 10, { mergeShortFinal: 2 }).at(-1)).toEqual(['24', '31']);
    expect(ranges(2026, 9, { mergeShortFinal: 2 })).toHaveLength(5);
  });

  it('febrero de año bisiesto cubre los 29 días', () => {
    const w = weeksOfMonth(2028, 2);
    expect(w[0]!.from).toBe('2028-02-01');
    expect(w.at(-1)!.to).toBe('2028-02-29');
  });

  it('un mes que empieza en sábado arranca con semana completa', () => {
    // agosto 2026 empieza en sábado
    expect(ranges(2026, 8)[0]).toEqual(['01', '07']);
  });

  it('respeta un día de inicio distinto (lunes)', () => {
    expect(ranges(2026, 10, { weekStart: 1 })[0]).toEqual(['01', '04']); // jue 1 – dom 4
  });

  it('las semanas son contiguas y cubren el mes', () => {
    for (let m = 1; m <= 12; m++) {
      const w = weeksOfMonth(2026, m);
      expect(w[0]!.from.slice(8)).toBe('01');
      for (let i = 1; i < w.length; i++) expect(addDays(w[i - 1]!.to, 1)).toBe(w[i]!.from);
    }
  });
});

describe('weekOf / weekLabel', () => {
  it('ubica una fecha en su semana', () => {
    const w = weekOf('2026-10-05');
    expect(w).toMatchObject({ month: '2026-10', index: 2, from: '2026-10-03', to: '2026-10-09' });
    expect(weekLabel(w)).toBe('Semana 2 · 3 al 9 de oct 2026');
  });
});

describe('dates', () => {
  it('opera con fechas de calendario', () => {
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
    expect(diffDays('2026-10-01', '2026-10-15')).toBe(14);
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    expect(formatMonth('2026-10')).toBe('Octubre 2026');
    expect(formatMonthShort('2026-10')).toBe('Oct-26');
    expect(formatRange('2026-09-28', '2026-10-02')).toBe('28 sep al 2 oct 2026');
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-02-28')).toBe(true);
  });
});
