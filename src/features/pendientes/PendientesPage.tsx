import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { Can } from '@/core/auth/session';
import { formatDate, today } from '@/core/utils/dates';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Field, Select, TextInput } from '@/shared/ui/form';
import { Badge, Card, EmptyState, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { cancelarPendiente, completarPendiente, listPendientes, type Pendiente } from './pendientes.service';

const FILTROS = [0, 7, 15, 30];

export default function PendientesPage() {
  const { db } = useServices();
  const navigate = useNavigate();
  const [minDias, setMinDias] = useState(0);
  const [accion, setAccion] = useState<{ p: Pendiente; estudioId: string; label: string } | null>(null);
  const [fecha, setFecha] = useState(today());

  const list = useQuery({
    queryKey: [...qk.pendientes, 'list', minDias],
    queryFn: () => listPendientes(db, { minDias }),
  });
  const completar = useServiceMutation(
    (ctx, v: { atencionId: string; estudioId: string; fecha: string }) =>
      completarPendiente(ctx, v.atencionId, v.estudioId, v.fecha),
    { invalidate: DATOS_ATENCIONES, success: 'Estudio completado' },
  );
  const cancelar = useServiceMutation(
    (ctx, v: { atencionId: string; estudioId: string }) => cancelarPendiente(ctx, v.atencionId, v.estudioId),
    { invalidate: DATOS_ATENCIONES, success: 'Estudio cancelado' },
  );
  const close = () => setAccion(null);

  return (
    <>
      <PageHeader
        back="/mas"
        title="Pendientes"
        subtitle={list.data ? `${list.data.length} atenciones` : undefined}
      />
      <Page>
        <Card>
          <Field label="Mostrar">
            {(id) => (
              <Select id={id} value={minDias} onChange={(e) => setMinDias(Number(e.target.value))}>
                {FILTROS.map((d) => (
                  <option key={d} value={d}>
                    {d ? `Con más de ${d} días` : 'Todos'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </Card>
        {!list.data ? (
          <Spinner />
        ) : !list.data.length ? (
          <EmptyState icon="check" title="No hay estudios pendientes" />
        ) : (
          list.data.map((p) => (
            <Card key={p.atencionId}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <button
                  type="button"
                  className="text-left"
                  onClick={() => navigate(`/atenciones/${p.atencionId}`)}
                >
                  <p className="font-semibold text-slate-800">Folio {p.folio}</p>
                  <p className="text-sm text-slate-500">
                    {formatDate(p.fecha)} · {p.paquete}
                    {p.contacto ? ` · Tel. ${p.contacto}` : ''}
                  </p>
                </button>
                <Badge tone={p.dias > 15 ? 'red' : p.dias > 7 ? 'amber' : 'slate'}>{p.dias} días</Badge>
              </div>
              <ul className="space-y-2">
                {p.estudios.map((e) => (
                  <li
                    key={e.estudioId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2"
                  >
                    <span className="text-sm">{e.label}</span>
                    <Can perm="pendientes.completar">
                      <Button
                        size="sm"
                        icon="check"
                        onClick={() => {
                          setFecha(today());
                          setAccion({ p, estudioId: e.estudioId, label: e.label });
                        }}
                      >
                        Completar
                      </Button>
                    </Can>
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}
      </Page>

      <Dialog
        open={!!accion}
        onClose={close}
        title={accion ? `${accion.label} · Folio ${accion.p.folio}` : ''}
        footer={
          <>
            <Button
              variant="ghost"
              loading={cancelar.isPending}
              onClick={() =>
                accion &&
                cancelar.mutate(
                  { atencionId: accion.p.atencionId, estudioId: accion.estudioId },
                  { onSuccess: close },
                )
              }
            >
              Ya no lo hará
            </Button>
            <Button
              loading={completar.isPending}
              onClick={() =>
                accion &&
                completar.mutate(
                  { atencionId: accion.p.atencionId, estudioId: accion.estudioId, fecha },
                  { onSuccess: close },
                )
              }
            >
              Marcar realizado
            </Button>
          </>
        }
      >
        <Field label="Fecha en que se realizó">
          {(id) => (
            <TextInput
              id={id}
              type="date"
              max={today()}
              min={accion?.p.fecha}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          )}
        </Field>
      </Dialog>
    </>
  );
}
