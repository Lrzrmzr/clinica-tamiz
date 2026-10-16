import { useMemo } from 'react';
import { addMonths, formatMonth, formatRange, monthOf, today } from '@/core/utils/dates';
import { weeksOfIsoMonth, type WeekOptions } from '@/core/utils/weeks';
import type { MonthWeek } from './period';
import { Select } from '@/shared/ui/form';

/** Selector de mes y semana (mismo componente en listado y reportes, §5.4 y §6.1). */
export function PeriodPicker({
  value,
  onChange,
  weekOptions,
  allowWholeMonth = true,
  monthsBack = 24,
}: {
  value: MonthWeek;
  onChange: (v: MonthWeek) => void;
  weekOptions: WeekOptions;
  allowWholeMonth?: boolean;
  monthsBack?: number;
}) {
  const months = useMemo(() => {
    const current = monthOf(today());
    return Array.from({ length: monthsBack }, (_, i) => addMonths(current, -i));
  }, [monthsBack]);
  const weeks = weeksOfIsoMonth(value.month, weekOptions);

  return (
    <div className="grid grid-cols-2 gap-2">
      <Select
        aria-label="Mes"
        value={value.month}
        onChange={(e) => onChange({ month: e.target.value, week: allowWholeMonth ? 0 : 1 })}
      >
        {months.map((m) => (
          <option key={m} value={m}>
            {formatMonth(m)}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Semana"
        value={value.week}
        onChange={(e) => onChange({ ...value, week: Number(e.target.value) })}
      >
        {allowWholeMonth && <option value={0}>Mes completo</option>}
        {weeks.map((w) => (
          <option key={w.index} value={w.index}>
            Semana {w.index} ({formatRange(w.from, w.to)})
          </option>
        ))}
      </Select>
    </div>
  );
}
