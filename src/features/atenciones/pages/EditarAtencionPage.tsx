import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { consultarBitacora } from '@/core/audit/bitacora';
import { Can } from '@/core/auth/session';
import { formatDateTime } from '@/core/utils/dates';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/Dialog';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { useToast } from '@/shared/ui/toast-context';
import { eliminarAtencion, getAtencion, restaurarAtencion, toInput } from '../atenciones.service';
import { AtencionForm } from '../components/AtencionForm';

export default function EditarAtencionPage() {
  const { id = '' } = useParams();
  const { db } = useServices();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const atencion = useQuery({
    queryKey: [...qk.atenciones, 'detalle', id],
    queryFn: () => getAtencion(db, id),
  });
  const historial = useQuery({
    queryKey: [...qk.bitacora, 'atencion', id],
    queryFn: () => consultarBitacora(db, { entidad: 'atencion', entidadId: id, limit: 20 }),
  });

  const restaurar = useServiceMutation((ctx, atencionId: string) => restaurarAtencion(ctx, atencionId), {
    invalidate: DATOS_ATENCIONES,
    success: 'Atención restaurada',
  });
  const eliminar = useServiceMutation((ctx, atencionId: string) => eliminarAtencion(ctx, atencionId), {
    invalidate: DATOS_ATENCIONES,
  });

  if (atencion.isLoading) return <Spinner />;
  if (!atencion.data) return <Alert>No se encontró la atención.</Alert>;
  const a = atencion.data;

  return (
    <>
      <PageHeader
        back="/atenciones"
        title={`Folio ${a.folio}`}
        subtitle={a.origen === 'importacion' ? `Importado de ${a.origenRef ?? 'Excel'}` : 'Editar atención'}
        actions={
          !a.deletedAt && (
            <Can perm="atenciones.eliminar">
              <Button
                variant="ghost"
                icon="trash"
                aria-label="Eliminar"
                onClick={() => setConfirmDelete(true)}
              />
            </Can>
          )
        }
      />
      <Page>
        {a.deletedAt ? (
          <Alert tone="amber" title="Esta atención está eliminada">
            <Button size="sm" variant="secondary" onClick={() => restaurar.mutate(a.id)}>
              Restaurar
            </Button>
          </Alert>
        ) : (
          <AtencionForm
            atencionId={a.id}
            initial={{ ...toInput(a), folio: String(a.folio) }}
            onSaved={() => {
              toast.success('Cambios guardados');
              navigate('/atenciones');
            }}
          />
        )}

        {!!historial.data?.length && (
          <Card title="Historial">
            <ul className="space-y-2 text-sm">
              {historial.data.map((h) => (
                <li key={h.id} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-slate-800">
                    <span className="font-medium capitalize">{h.accion.replace('_', ' ')}</span> ·{' '}
                    {formatDateTime(h.fecha)} · {h.usuario}
                  </p>
                  {h.despues && h.accion === 'editar' && (
                    <p className="text-xs break-words text-slate-500">
                      Campos: {Object.keys(h.despues).join(', ')}
                    </p>
                  )}
                  {h.motivo && <p className="text-xs text-slate-500">Motivo: {h.motivo}</p>}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Page>

      <ConfirmDialog
        open={confirmDelete}
        danger
        title={`¿Eliminar el folio ${a.folio}?`}
        confirmLabel="Eliminar"
        loading={eliminar.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() =>
          eliminar.mutate(a.id, {
            onSuccess: () => {
              setConfirmDelete(false);
              navigate('/atenciones');
              toast.show(`Folio ${a.folio} eliminado`, {
                action: { label: 'Deshacer', onClick: () => restaurar.mutate(a.id) },
              });
            },
          })
        }
      >
        <p>Dejará de contar en reportes. Podrás deshacerlo durante unos segundos o restaurarlo después.</p>
      </ConfirmDialog>
    </>
  );
}
