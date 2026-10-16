import { today } from '@/core/utils/dates';
import type { WeekOptions } from '@/core/utils/weeks';
import { PeriodPicker } from '@/shared/components/PeriodPicker';
import { ChoiceGroup, Field, TextInput } from '@/shared/ui/form';
import type { PeriodMode, PeriodState } from './period-state';

/** Selector de periodo común (§6.1): semanal, mensual o rango libre. */
export function PeriodControls({
  value,
  onChange,
  modes,
  weekOptions,
}: {
  value: PeriodState;
  onChange: (v: PeriodState) => void;
  modes: PeriodMode[];
  weekOptions: WeekOptions;
}) {
  return (
    <div className="space-y-3">
      {modes.length > 1 && (
        <ChoiceGroup
          name="tipo"
          ariaLabel="Tipo de periodo"
          columns={3}
          value={value.mode}
          onChange={(mode) => onChange({ ...value, mode })}
          options={modes.map((m) => ({
            value: m,
            label: { semana: 'Semanal', mes: 'Mensual', rango: 'Rango libre' }[m],
          }))}
        />
      )}
      {value.mode === 'semana' && (
        <PeriodPicker
          allowWholeMonth={false}
          weekOptions={weekOptions}
          value={{ month: value.month, week: value.week || 1 }}
          onChange={(v) => onChange({ ...value, month: v.month, week: v.week })}
        />
      )}
      {value.mode === 'mes' && (
        <PeriodPicker
          weekOptions={weekOptions}
          value={{ month: value.month, week: 0 }}
          onChange={(v) => onChange({ ...value, month: v.month })}
        />
      )}
      {value.mode === 'rango' && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Desde">
            {(id) => (
              <TextInput
                id={id}
                type="date"
                max={value.hasta}
                value={value.desde}
                onChange={(e) => onChange({ ...value, desde: e.target.value })}
              />
            )}
          </Field>
          <Field label="Hasta">
            {(id) => (
              <TextInput
                id={id}
                type="date"
                min={value.desde}
                max={today()}
                value={value.hasta}
                onChange={(e) => onChange({ ...value, hasta: e.target.value })}
              />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}
