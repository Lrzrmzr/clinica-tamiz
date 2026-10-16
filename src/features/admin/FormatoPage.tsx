import { useToast } from '@/shared/ui/toast-context';
import { Button } from '@/shared/ui/Button';
import { ChoiceGroup, Checkbox, Field, TextArea, TextInput } from '@/shared/ui/form';
import { Page, PageHeader } from '@/shared/ui/layout';
import { SettingsForm } from './components/SettingsForm';

const MAX_LOGO_BYTES = 300_000;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Formato de reportes (§9.6): encabezado del PDF y opciones del Excel compatible. */
export default function FormatoPage() {
  const toast = useToast();
  return (
    <>
      <PageHeader back="/admin" title="Formato de reportes" />
      <Page>
        <SettingsForm
          keys={[
            'clinica.nombre',
            'clinica.direccion',
            'clinica.logo',
            'reportes.excel_incluir_conteo',
            'reportes.excel_indicadores',
          ]}
        >
          {(v, set, errors) => (
            <>
              <h2 className="font-semibold">Encabezado del PDF</h2>
              <Field label="Nombre de la clínica" error={errors['clinica.nombre']}>
                {(id) => (
                  <TextInput
                    id={id}
                    value={v['clinica.nombre']}
                    maxLength={80}
                    onChange={(e) => set('clinica.nombre', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Dirección" error={errors['clinica.direccion']}>
                {(id) => (
                  <TextArea
                    id={id}
                    value={v['clinica.direccion']}
                    maxLength={200}
                    onChange={(e) => set('clinica.direccion', e.target.value)}
                  />
                )}
              </Field>
              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-700">Logo (PNG o JPG, máx. 300 KB)</p>
                {v['clinica.logo'] && (
                  <img
                    src={v['clinica.logo']}
                    alt="Logo actual"
                    className="h-16 rounded ring-1 ring-slate-200"
                  />
                )}
                <div className="flex gap-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    aria-label="Logo"
                    className="text-sm"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > MAX_LOGO_BYTES) return toast.error('El logo pesa más de 300 KB');
                      set('clinica.logo', await readAsDataUrl(f));
                    }}
                  />
                  {v['clinica.logo'] && (
                    <Button size="sm" variant="ghost" onClick={() => set('clinica.logo', '')}>
                      Quitar
                    </Button>
                  )}
                </div>
              </div>
              <h2 className="pt-2 font-semibold">Excel compatible</h2>
              <Checkbox
                label="Incluir CONTEO, PENDIENTE y FECHA DE CONT"
                description="Formato de septiembre (23 columnas). Desmarcado: formato de octubre (20 columnas)"
                checked={v['reportes.excel_incluir_conteo'] !== '0'}
                onChange={(c) => set('reportes.excel_incluir_conteo', c ? '1' : '0')}
              />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-700">Indicadores CARDIO/AUDI/VISUAL/CADERA</p>
                <ChoiceGroup
                  name="indicadores"
                  columns={2}
                  value={v['reportes.excel_indicadores'] === 'realizado' ? 'realizado' : 'incluido'}
                  onChange={(x) => set('reportes.excel_indicadores', x)}
                  options={[
                    { value: 'incluido', label: '1 si el estudio está incluido' },
                    { value: 'realizado', label: '1 solo si ya se realizó' },
                  ]}
                />
              </div>
            </>
          )}
        </SettingsForm>
      </Page>
    </>
  );
}
