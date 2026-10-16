import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { consultarBitacora, type AccionBitacora, type EntidadBitacora } from '@/core/audit/bitacora';
import { addDays, formatDateTime, parseIsoDate, today } from '@/core/utils/dates';
import { Button } from '@/shared/ui/Button';
import { Field, Select, TextInput } from '@/shared/ui/form';
import { Card, EmptyState, Page, PageHeader, Spinner } from '@/shared/ui/layout';

const ENTIDADES: EntidadBitacora[] = [
  'atencion',
  'atencion_estudio',
  'catalogo_item',
  'paquete',
  'estudio',
  'medio_referencia',
  'pediatra',
  'import_alias',
  'app_settings',
  'usuario',
  'base_datos',
  'texto_libre',
];
const ACCIONES: AccionBitacora[] = [
  'crear',
  'editar',
  'eliminar',
  'restaurar_registro',
  'activar',
  'desactivar',
  'borrar',
  'fusionar',
  'importar',
  'completar',
  'cancelar',
  'respaldo_crear',
  'respaldo_restaurar',
  'config_importar',
  'purgar',
  'promover',
];
const PAGE = 50;

const fmt = (v: unknown) =>
  v === null || v === undefined || v === '' ? '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v);

/** Bitácora (§9.5): filtros por fecha, entidad y acción, con el detalle antes/después. */
export default function BitacoraPage() {
  const { db } = useServices();
  const [desde, setDesde] = useState(addDays(today(), -30));
  const [hasta, setHasta] = useState(today());
  const [entidad, setEntidad] = useState<EntidadBitacora | ''>('');
  const [accion, setAccion] = useState<AccionBitacora | ''>('');
  const [limit, setLimit] = useState(PAGE);
  const filtro = {
    // La bitácora guarda UTC: los límites del día local se convierten a UTC.
    desde: parseIsoDate(desde).toISOString(),
    hasta: parseIsoDate(addDays(hasta, 1)).toISOString(),
    entidad: entidad || undefined,
    accion: accion || undefined,
    limit,
  };
  const list = useQuery({ queryKey: [...qk.bitacora, filtro], queryFn: () => consultarBitacora(db, filtro) });

  return (
    <>
      <PageHeader back="/admin" title="Bitácora" />
      <Page>
        <Card className="grid grid-cols-2 gap-2">
          <Field label="Desde">
            {(id) => (
              <TextInput id={id} type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            )}
          </Field>
          <Field label="Hasta">
            {(id) => (
              <TextInput id={id} type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            )}
          </Field>
          <Select
            aria-label="Entidad"
            value={entidad}
            onChange={(e) => setEntidad(e.target.value as EntidadBitacora | '')}
          >
            <option value="">Todas las entidades</option>
            {ENTIDADES.map((x) => (
              <option key={x} value={x}>
                {x.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Acción"
            value={accion}
            onChange={(e) => setAccion(e.target.value as AccionBitacora | '')}
          >
            <option value="">Todas las acciones</option>
            {ACCIONES.map((x) => (
              <option key={x} value={x}>
                {x.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
        </Card>
        {!list.data ? (
          <Spinner />
        ) : !list.data.length ? (
          <EmptyState icon="history" title="Sin movimientos en el periodo" />
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-slate-100 text-sm">
              {list.data.map((b) => (
                <li key={b.id} className="space-y-1 px-4 py-3">
                  <p>
                    <span className="font-medium capitalize">{b.accion.replace(/_/g, ' ')}</span> ·{' '}
                    <span className="text-slate-600">{b.entidad.replace(/_/g, ' ')}</span>
                    <span className="float-right text-xs text-slate-500">
                      {formatDateTime(b.fecha)} · {b.usuario}
                    </span>
                  </p>
                  {b.despues && (
                    <ul className="text-xs text-slate-600">
                      {Object.entries(b.despues).map(([k, v]) => (
                        <li key={k} className="break-words">
                          <span className="font-mono">{k}</span>:{' '}
                          {b.antes && k in b.antes ? `${fmt(b.antes[k])} → ` : ''}
                          {fmt(v)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {b.motivo && <p className="text-xs text-amber-800">Motivo: {b.motivo}</p>}
                </li>
              ))}
            </ul>
            {list.data.length === limit && (
              <div className="p-3 text-center">
                <Button variant="secondary" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                  Ver más
                </Button>
              </div>
            )}
          </Card>
        )}
      </Page>
    </>
  );
}
