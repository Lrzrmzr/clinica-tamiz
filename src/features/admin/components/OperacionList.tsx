import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { Can } from '@/core/auth/session';
import { borrar, impacto, reordenar, setActivo } from '@/features/catalogos/operacion.service';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/Dialog';
import { Card } from '@/shared/ui/layout';
import { moveId } from './reorder';
import { EstadoBadges, ReorderButtons } from './RowActions';

type Tabla = 'paquetes' | 'estudios' | 'medios_referencia';

interface Item {
  id: string;
  code: string;
  label: string;
  active: boolean;
  soloHistorico?: boolean;
}

/** Lista común de un catálogo de operación: orden, activar/desactivar, borrar si no se usó. */
export function OperacionList<T extends Item>({
  tabla,
  title,
  items,
  detail,
  onEdit,
  onNew,
}: {
  tabla: Tabla;
  title: string;
  items: T[];
  detail?: (item: T) => ReactNode;
  onEdit: (item: T) => void;
  onNew: () => void;
}) {
  const { db } = useServices();
  const [confirm, setConfirm] = useState<{ item: T; action: 'activar' | 'desactivar' | 'borrar' } | null>(
    null,
  );
  const uso = useQuery({
    queryKey: [...qk.catalogos, 'impacto', tabla, confirm?.item.id],
    queryFn: () => impacto(db, tabla, confirm!.item.id),
    enabled: !!confirm,
  });
  const reorder = useServiceMutation((ctx, ids: string[]) => reordenar(ctx, tabla, ids), {
    invalidate: [qk.catalogos],
  });
  const accion = useServiceMutation(
    (ctx, v: { item: T; action: 'activar' | 'desactivar' | 'borrar' }) =>
      v.action === 'borrar'
        ? borrar(ctx, tabla, v.item.id)
        : setActivo(ctx, tabla, v.item.id, v.action === 'activar'),
    { invalidate: [qk.catalogos], success: 'Cambio guardado' },
  );

  return (
    <>
      <Card
        title={title}
        actions={
          <Can perm="catalogos.editar">
            <Button size="sm" icon="plus" onClick={onNew}>
              Agregar
            </Button>
          </Can>
        }
      >
        <ul className="divide-y divide-slate-100">
          {items.map((it, i) => (
            <li key={it.id} className="flex items-center gap-2 py-2">
              <ReorderButtons
                index={i}
                total={items.length}
                disabled={reorder.isPending}
                onMove={(from, to) =>
                  reorder.mutate(
                    moveId(
                      items.map((x) => x.id),
                      from,
                      to,
                    ),
                  )
                }
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {it.label} <span className="text-xs text-slate-400">({it.code})</span>
                </p>
                {detail && <div className="text-xs text-slate-500">{detail(it)}</div>}
                <EstadoBadges active={it.active} soloHistorico={it.soloHistorico} />
              </div>
              <Can perm="catalogos.editar">
                <Button
                  size="sm"
                  variant="ghost"
                  icon="edit"
                  aria-label={`Editar ${it.label}`}
                  onClick={() => onEdit(it)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirm({ item: it, action: it.active ? 'desactivar' : 'activar' })}
                >
                  {it.active ? 'Desactivar' : 'Activar'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="trash"
                  aria-label={`Borrar ${it.label}`}
                  onClick={() => setConfirm({ item: it, action: 'borrar' })}
                />
              </Can>
            </li>
          ))}
        </ul>
      </Card>
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm
            ? `¿${confirm.action[0]!.toUpperCase()}${confirm.action.slice(1)} "${confirm.item.label}"?`
            : ''
        }
        danger={confirm?.action === 'borrar'}
        loading={accion.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && accion.mutate(confirm, { onSettled: () => setConfirm(null) })}
      >
        {uso.data && <p>Se usa en {uso.data.atenciones} atenciones.</p>}
        {confirm?.action === 'borrar' && <p>Solo se puede borrar si nunca se usó; si no, desactívalo.</p>}
      </ConfirmDialog>
    </>
  );
}
