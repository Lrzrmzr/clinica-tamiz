import { DIAS_SEMANA } from '@/core/utils/dates';
import { Checkbox, Field, Select, TextInput } from '@/shared/ui/form';
import { Page, PageHeader } from '@/shared/ui/layout';
import { SettingsForm } from './components/SettingsForm';

const num = (v: string) => v.replace(/\D/g, '');

/** Parámetros (§9.6): semana, folio, umbrales de validación, pendientes y respaldo. */
export default function ParametrosPage() {
  return (
    <>
      <PageHeader back="/admin" title="Parámetros" />
      <Page>
        <SettingsForm
          keys={[
            'semana.inicio',
            'semana.unir_final_corta',
            'folio.siguiente',
            'validacion.dias_antiguedad',
            'validacion.salto_folio',
            'pendientes.sugerir_menor_1_mes',
            'respaldo.recordatorio_dias',
          ]}
        >
          {(v, set, errors) => (
            <>
              <h2 className="font-semibold">Semana de la clínica</h2>
              <Field
                label="La semana empieza el"
                error={errors['semana.inicio']}
                hint="Hoy: sábado a viernes (§4)"
              >
                {(id) => (
                  <Select
                    id={id}
                    value={v['semana.inicio']}
                    onChange={(e) => set('semana.inicio', e.target.value)}
                  >
                    {DIAS_SEMANA.map((d, i) => (
                      <option key={d} value={String(i)}>
                        {d}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field
                label="Unir la última semana del mes si tiene menos de (días)"
                error={errors['semana.unir_final_corta']}
                hint="0 = nunca. Ej.: con 2, el sábado 31 de octubre se une a la semana anterior"
              >
                {(id) => (
                  <Select
                    id={id}
                    value={v['semana.unir_final_corta']}
                    onChange={(e) => set('semana.unir_final_corta', e.target.value)}
                  >
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={String(n)}>
                        {n}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <h2 className="pt-2 font-semibold">Folio y validaciones</h2>
              <Field
                label="Folio siguiente"
                error={errors['folio.siguiente']}
                hint="Se sugiere en cada captura"
              >
                {(id) => (
                  <TextInput
                    id={id}
                    inputMode="numeric"
                    value={v['folio.siguiente']}
                    onChange={(e) => set('folio.siguiente', num(e.target.value))}
                  />
                )}
              </Field>
              <Field
                label="Advertir fechas con más de (días) de antigüedad"
                error={errors['validacion.dias_antiguedad']}
              >
                {(id) => (
                  <TextInput
                    id={id}
                    inputMode="numeric"
                    value={v['validacion.dias_antiguedad']}
                    onChange={(e) => set('validacion.dias_antiguedad', num(e.target.value))}
                  />
                )}
              </Field>
              <Field label="Advertir saltos de folio mayores a" error={errors['validacion.salto_folio']}>
                {(id) => (
                  <TextInput
                    id={id}
                    inputMode="numeric"
                    value={v['validacion.salto_folio']}
                    onChange={(e) => set('validacion.salto_folio', num(e.target.value))}
                  />
                )}
              </Field>
              <Checkbox
                label="Sugerir visual y cadera como pendientes en bebés de menos de 1 mes"
                checked={v['pendientes.sugerir_menor_1_mes'] === '1'}
                onChange={(c) => set('pendientes.sugerir_menor_1_mes', c ? '1' : '0')}
              />
              <Field label="Recordar respaldo cada (días)" error={errors['respaldo.recordatorio_dias']}>
                {(id) => (
                  <TextInput
                    id={id}
                    inputMode="numeric"
                    value={v['respaldo.recordatorio_dias']}
                    onChange={(e) => set('respaldo.recordatorio_dias', num(e.target.value))}
                  />
                )}
              </Field>
            </>
          )}
        </SettingsForm>
      </Page>
    </>
  );
}
