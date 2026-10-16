import { useState, type ReactNode } from 'react';
import { qk } from '@/app/query-keys';
import { AppError } from '@/core/errors/app-error';
import { updateSettings, type SETTINGS_SCHEMA } from '@/core/settings/settings';
import { useSettings } from '@/features/catalogos/hooks';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Card, Spinner } from '@/shared/ui/layout';

export type SettingKey = keyof typeof SETTINGS_SCHEMA;
export type Values = Partial<Record<SettingKey, string>>;

/** Formulario de parámetros: guarda solo las claves que cambiaron (con bitácora). */
export function SettingsForm({
  keys,
  children,
}: {
  keys: SettingKey[];
  children: (
    v: Values,
    set: (k: SettingKey, value: string) => void,
    errors: Record<string, string>,
  ) => ReactNode;
}) {
  const settings = useSettings();
  if (!settings.data) return <Spinner />;
  return (
    <Inner initial={Object.fromEntries(keys.map((k) => [k, settings.data[k] ?? '']))} children={children} />
  );
}

function Inner({
  initial,
  children,
}: {
  initial: Values;
  children: (
    v: Values,
    set: (k: SettingKey, value: string) => void,
    errors: Record<string, string>,
  ) => ReactNode;
}) {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const changed = Object.fromEntries(
    Object.entries(values).filter(([k, v]) => initial[k as SettingKey] !== v),
  ) as Values;
  const save = useServiceMutation((ctx) => updateSettings(ctx, changed), {
    invalidate: [qk.settings, qk.reportes, qk.atenciones],
    success: 'Parámetros guardados',
    silent: true,
  });
  return (
    <Card>
      <div className="space-y-4">
        {children(values, (k, v) => setValues((s) => ({ ...s, [k]: v })), errors)}
        <Button
          disabled={!Object.keys(changed).length}
          loading={save.isPending}
          onClick={() =>
            save.mutate(undefined, {
              onSuccess: () => setErrors({}),
              onError: (e) =>
                AppError.is(e) && setErrors(Object.fromEntries(e.issues.map((i) => [i.field, i.message]))),
            })
          }
        >
          Guardar cambios
        </Button>
      </div>
    </Card>
  );
}
