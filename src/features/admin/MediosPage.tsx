import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { AppError, errorMessage } from '@/core/errors/app-error';
import type { MedioReferencia } from '@/features/catalogos/catalogos.types';
import { useCatalogos } from '@/features/catalogos/hooks';
import { actualizarMedio, crearMedio } from '@/features/catalogos/operacion.service';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Checkbox, Field, TextInput } from '@/shared/ui/form';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { convertirOtroEnMedio, valoresTexto } from './admin.service';
import { OperacionList } from './components/OperacionList';

export default function MediosPage() {
  const { db } = useServices();
  const { data: s } = useCatalogos();
  const [editing, setEditing] = useState<MedioReferencia | 'nuevo' | null>(null);
  const [convertir, setConvertir] = useState<string | null>(null);
  const otros = useQuery({
    queryKey: [...qk.catalogos, 'otros'],
    queryFn: () => valoresTexto(db, 'medio_referencia_otro'),
  });

  // Agrupa por forma normalizada para sugerir medios nuevos.
  const grupos = new Map<string, { label: string; veces: number }>();
  for (const v of otros.data ?? []) {
    const g = grupos.get(v.norm) ?? { label: v.valor, veces: 0 };
    g.veces += v.veces;
    grupos.set(v.norm, g);
  }

  return (
    <>
      <PageHeader back="/admin" title="Medios de referencia" />
      <Page>
        {!s ? (
          <Spinner />
        ) : (
          <OperacionList
            tabla="medios_referencia"
            title="Medios"
            items={s.medios}
            detail={(m) =>
              [
                m.requierePediatra && 'Exige pediatra',
                m.requiereTexto && 'Pide texto',
                `Excel: ${m.exportLabel ?? m.label}`,
              ]
                .filter(Boolean)
                .join(' · ')
            }
            onEdit={setEditing}
            onNew={() => setEditing('nuevo')}
          />
        )}
        {grupos.size > 0 && (
          <Card title='Textos capturados en "Otro"'>
            <ul className="divide-y divide-slate-100">
              {[...grupos.entries()]
                .sort((a, b) => b[1].veces - a[1].veces)
                .map(([norm, g]) => (
                  <li key={norm} className="flex items-center justify-between py-2 text-sm">
                    <span>
                      {g.label} <span className="text-slate-500">({g.veces})</span>
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => setConvertir(norm)}>
                      Convertir en medio
                    </Button>
                  </li>
                ))}
            </ul>
          </Card>
        )}
      </Page>
      {editing && (
        <MedioDialog medio={editing === 'nuevo' ? null : editing} onClose={() => setEditing(null)} />
      )}
      {convertir && (
        <MedioDialog
          medio={null}
          convertirDesde={{ norm: convertir, label: grupos.get(convertir)!.label }}
          onClose={() => setConvertir(null)}
        />
      )}
    </>
  );
}

function MedioDialog({
  medio,
  convertirDesde,
  onClose,
}: {
  medio: MedioReferencia | null;
  convertirDesde?: { norm: string; label: string };
  onClose: () => void;
}) {
  const [code, setCode] = useState(
    convertirDesde ? convertirDesde.norm.replace(/[^A-Z0-9]/g, '').slice(0, 10) : '',
  );
  const [label, setLabel] = useState(medio?.label ?? convertirDesde?.label ?? '');
  const [exportLabel, setExportLabel] = useState(medio?.exportLabel ?? '');
  const [requierePediatra, setRP] = useState(medio?.requierePediatra ?? false);
  const [requiereTexto, setRT] = useState(medio?.requiereTexto ?? false);
  const [error, setError] = useState<string>();
  const save = useServiceMutation(
    async (ctx) => {
      const data = { label, exportLabel: exportLabel || null, requierePediatra, requiereTexto };
      if (medio) return actualizarMedio(ctx, medio.id, data);
      const id = await crearMedio(ctx, { code, ...data });
      if (convertirDesde) await convertirOtroEnMedio(ctx, convertirDesde.norm, id);
    },
    { invalidate: [qk.catalogos, ...DATOS_ATENCIONES], success: 'Medio guardado', silent: true },
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={
        medio
          ? `Editar ${medio.label}`
          : convertirDesde
            ? `Convertir "${convertirDesde.label}" en medio`
            : 'Nuevo medio'
      }
      footer={
        <Button
          loading={save.isPending}
          onClick={() =>
            save.mutate(undefined, {
              onSuccess: onClose,
              onError: (e) =>
                setError(
                  AppError.is(e) && e.issues[0]
                    ? `${e.issues[0].field}: ${e.issues[0].message}`
                    : errorMessage(e),
                ),
            })
          }
        >
          Guardar
        </Button>
      }
    >
      {error && <Alert>{error}</Alert>}
      {convertirDesde && (
        <p className="text-sm">Las atenciones con ese texto en "Otro" se reasignarán al medio nuevo.</p>
      )}
      {!medio && (
        <Field label="Código">
          {(id) => <TextInput id={id} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />}
        </Field>
      )}
      <Field label="Nombre">
        {(id) => <TextInput id={id} value={label} onChange={(e) => setLabel(e.target.value)} />}
      </Field>
      <Field label="Texto en Excel compatible">
        {(id) => (
          <TextInput
            id={id}
            value={exportLabel}
            onChange={(e) => setExportLabel(e.target.value.toUpperCase())}
          />
        )}
      </Field>
      <Checkbox label="Requiere pediatra" checked={requierePediatra} onChange={setRP} />
      <Checkbox label="Requiere texto (como 'Otro')" checked={requiereTexto} onChange={setRT} />
    </Dialog>
  );
}
