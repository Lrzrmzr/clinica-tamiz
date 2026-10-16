import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { AppError, errorMessage } from '@/core/errors/app-error';
import type { Estudio } from '@/features/catalogos/catalogos.types';
import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import { useCatalogos } from '@/features/catalogos/hooks';
import { actualizarEstudio, crearEstudio } from '@/features/catalogos/operacion.service';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Checkbox, Field, TextInput } from '@/shared/ui/form';
import { Alert, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { OperacionList } from './components/OperacionList';

export default function EstudiosPage() {
  const { data: s } = useCatalogos();
  const [editing, setEditing] = useState<Estudio | 'nuevo' | null>(null);
  return (
    <>
      <PageHeader back="/admin" title="Estudios" />
      <Page>
        {!s ? (
          <Spinner />
        ) : (
          <OperacionList
            tabla="estudios"
            title="Estudios"
            items={s.estudios}
            detail={(e) => `Columna Excel: ${e.excelCol}${e.grupo ? ` · Grupo excluyente: ${e.grupo}` : ''}`}
            onEdit={setEditing}
            onNew={() => setEditing('nuevo')}
          />
        )}
      </Page>
      {editing && (
        <EstudioDialog estudio={editing === 'nuevo' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function EstudioDialog({ estudio, onClose }: { estudio: Estudio | null; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [label, setLabel] = useState(estudio?.label ?? '');
  const [excelCol, setExcelCol] = useState(estudio?.excelCol ?? '');
  const [metabolico, setMetabolico] = useState(estudio?.grupo === GRUPO_METABOLICO);
  const [error, setError] = useState<string>();
  const save = useServiceMutation(
    async (ctx) => {
      const grupo = metabolico ? GRUPO_METABOLICO : null;
      if (estudio) await actualizarEstudio(ctx, estudio.id, { label, excelCol, grupo });
      else await crearEstudio(ctx, { code, label, excelCol, grupo });
    },
    { invalidate: [qk.catalogos], success: 'Estudio guardado', silent: true },
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={estudio ? `Editar ${estudio.label}` : 'Nuevo estudio'}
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
      {!estudio && (
        <Field label="Código">
          {(id) => <TextInput id={id} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />}
        </Field>
      )}
      <Field label="Nombre">
        {(id) => <TextInput id={id} value={label} onChange={(e) => setLabel(e.target.value)} />}
      </Field>
      <Field label="Columna en Excel compatible" hint="CARDIO, AUDI, VISUAL, CADERA o META">
        {(id) => (
          <TextInput id={id} value={excelCol} onChange={(e) => setExcelCol(e.target.value.toUpperCase())} />
        )}
      </Field>
      <Checkbox
        label="Estudio metabólico"
        description="Los metabólicos son excluyentes entre sí (comparten la columna META)"
        checked={metabolico}
        onChange={setMetabolico}
      />
    </Dialog>
  );
}
