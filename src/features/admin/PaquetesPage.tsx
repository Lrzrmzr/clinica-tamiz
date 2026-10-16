import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { AppError, errorMessage } from '@/core/errors/app-error';
import type { Paquete } from '@/features/catalogos/catalogos.types';
import { useCatalogos } from '@/features/catalogos/hooks';
import {
  actualizarPaquete,
  crearPaquete,
  impacto,
  setComposicion,
} from '@/features/catalogos/operacion.service';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Checkbox, Field, TextInput } from '@/shared/ui/form';
import { Alert, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { OperacionList } from './components/OperacionList';

export default function PaquetesPage() {
  const catalogos = useCatalogos();
  const [editing, setEditing] = useState<Paquete | 'nuevo' | null>(null);
  const s = catalogos.data;
  const nombres = (ids: string[]) => ids.map((id) => s?.estudiosById.get(id)?.label).join(', ');
  return (
    <>
      <PageHeader back="/admin" title="Paquetes" />
      <Page>
        {!s ? (
          <Spinner />
        ) : (
          <OperacionList
            tabla="paquetes"
            title="Paquetes"
            items={s.paquetes}
            detail={(p) =>
              p.seleccionLibre ? 'Selección libre de estudios' : `Precarga: ${nombres(p.estudioIds)}`
            }
            onEdit={setEditing}
            onNew={() => setEditing('nuevo')}
          />
        )}
      </Page>
      {editing && s && (
        <PaqueteDialog paquete={editing === 'nuevo' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function PaqueteDialog({ paquete, onClose }: { paquete: Paquete | null; onClose: () => void }) {
  const { db } = useServices();
  const { data: s } = useCatalogos();
  const [code, setCode] = useState('');
  const [label, setLabel] = useState(paquete?.label ?? '');
  const [exportLabel, setExportLabel] = useState(paquete?.exportLabel ?? '');
  const [libre, setLibre] = useState(paquete?.seleccionLibre ?? false);
  const [soloHistorico, setSoloHistorico] = useState(paquete?.soloHistorico ?? false);
  const [estudios, setEstudios] = useState<string[]>(paquete?.estudioIds ?? []);
  const [error, setError] = useState<string>();
  const uso = useQuery({
    queryKey: [...qk.catalogos, 'impacto', 'paquetes', paquete?.id],
    queryFn: () => impacto(db, 'paquetes', paquete!.id),
    enabled: !!paquete,
  });

  const save = useServiceMutation(
    async (ctx) => {
      if (!paquete) {
        await crearPaquete(ctx, {
          code,
          label,
          exportLabel: exportLabel || null,
          seleccionLibre: libre,
          estudioIds: libre ? [] : estudios,
        });
        return;
      }
      await actualizarPaquete(ctx, paquete.id, { label, exportLabel: exportLabel || null, soloHistorico });
      const changed =
        estudios.length !== paquete.estudioIds.length ||
        estudios.some((e) => !paquete.estudioIds.includes(e));
      if (!paquete.seleccionLibre && changed) await setComposicion(ctx, paquete.id, estudios);
    },
    { invalidate: [qk.catalogos], success: 'Paquete guardado', silent: true },
  );
  const toggle = (id: string) =>
    setEstudios((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  const ordered = s?.estudios.filter((e) => estudios.includes(e.id)).map((e) => e.label) ?? [];

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={paquete ? `Editar ${paquete.label}` : 'Nuevo paquete'}
      footer={
        <Button
          loading={save.isPending}
          onClick={() =>
            save.mutate(undefined, {
              onSuccess: onClose,
              onError: (e) => setError(AppError.is(e) && e.issues[0] ? e.issues[0].message : errorMessage(e)),
            })
          }
        >
          Guardar
        </Button>
      }
    >
      {error && <Alert>{error}</Alert>}
      {paquete ? (
        <p className="text-xs text-slate-500">Código: {paquete.code} (no se puede cambiar)</p>
      ) : (
        <Field label="Código">
          {(id) => <TextInput id={id} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />}
        </Field>
      )}
      <Field label="Nombre">
        {(id) => <TextInput id={id} value={label} onChange={(e) => setLabel(e.target.value)} />}
      </Field>
      <Field label="Texto en Excel compatible" hint="Columna PAQUETE (p. ej. PAQUETE 4)">
        {(id) => <TextInput id={id} value={exportLabel} onChange={(e) => setExportLabel(e.target.value)} />}
      </Field>
      {!paquete && (
        <Checkbox
          label="Selección libre (Individual / combinado)"
          description="Los estudios se eligen en cada atención"
          checked={libre}
          onChange={setLibre}
        />
      )}
      {paquete && <Checkbox label="Solo histórico" checked={soloHistorico} onChange={setSoloHistorico} />}
      {!libre && !paquete?.seleccionLibre && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-slate-700">Composición</legend>
          {s?.estudios
            .filter((e) => e.active || estudios.includes(e.id))
            .map((e) => (
              <Checkbox
                key={e.id}
                label={e.label}
                checked={estudios.includes(e.id)}
                onChange={() => toggle(e.id)}
              />
            ))}
          <p className="rounded-lg bg-brand-50 p-2 text-sm text-brand-800">
            Este paquete precargará: {ordered.length ? ordered.join(', ') : '—'}
          </p>
          {!!uso.data?.atenciones && (
            <p className="text-xs text-slate-500">
              Cambiar la composición no altera las {uso.data.atenciones} atenciones previas: cada una guarda
              sus propios estudios.
            </p>
          )}
        </fieldset>
      )}
    </Dialog>
  );
}
