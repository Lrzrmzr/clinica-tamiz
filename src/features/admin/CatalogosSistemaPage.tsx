import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { Can } from '@/core/auth/session';
import { AppError, errorMessage } from '@/core/errors/app-error';
import { formatDate } from '@/core/utils/dates';
import {
  actualizarItem,
  borrarItem,
  crearItem,
  impactoItem,
  listCatalogos,
  listItems,
  reordenarItems,
  setItemActivo,
} from '@/features/catalogos/catalogos-sistema.service';
import type { CatalogoItem, CatalogoSistema, Impacto } from '@/features/catalogos/catalogos.types';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog, Dialog } from '@/shared/ui/Dialog';
import { Checkbox, Field, Select, TextArea, TextInput } from '@/shared/ui/form';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { moveId } from './components/reorder';
import { EstadoBadges, ReorderButtons } from './components/RowActions';

const RANGOS: CatalogoSistema[] = ['rango_edad_paciente', 'rango_edad_padres'];

/** Catálogos de sistema (listas cerradas protegidas, §2.4 y §9.7). */
export default function CatalogosSistemaPage() {
  const { db } = useServices();
  const [key, setKey] = useState<CatalogoSistema>('genero');
  const [editing, setEditing] = useState<CatalogoItem | 'nuevo' | null>(null);
  const [confirm, setConfirm] = useState<{
    item: CatalogoItem;
    action: 'activar' | 'desactivar' | 'borrar';
  } | null>(null);
  const catalogos = useQuery({ queryKey: [...qk.catalogos, 'sistema'], queryFn: () => listCatalogos(db) });
  const items = useQuery({ queryKey: [...qk.catalogos, 'items', key], queryFn: () => listItems(db, key) });
  const cat = catalogos.data?.find((c) => c.key === key);
  const protegido = cat?.proteccion === 'alta';

  const reorder = useServiceMutation((ctx, ids: string[]) => reordenarItems(ctx, key, ids), {
    invalidate: [qk.catalogos],
  });
  const accion = useServiceMutation(
    async (ctx, v: { item: CatalogoItem; action: 'activar' | 'desactivar' | 'borrar'; motivo?: string }) => {
      if (v.action === 'borrar') await borrarItem(ctx, v.item.id, v.motivo);
      else await setItemActivo(ctx, v.item.id, v.action === 'activar', v.motivo);
    },
    { invalidate: [qk.catalogos], success: 'Cambio guardado' },
  );

  return (
    <>
      <PageHeader back="/admin" title="Catálogos de sistema" />
      <Page>
        <Card>
          <Select
            aria-label="Catálogo"
            value={key}
            onChange={(e) => setKey(e.target.value as CatalogoSistema)}
          >
            {catalogos.data?.map((c) => (
              <option key={c.key} value={c.key}>
                {c.nombre}
              </option>
            ))}
          </Select>
          {protegido && (
            <p className="mt-2 text-xs text-slate-500">
              Catálogo protegido: el código no cambia, los cambios piden motivo y quedan en la bitácora.
            </p>
          )}
        </Card>
        {!items.data ? (
          <Spinner />
        ) : (
          <Card
            title={cat?.nombre}
            actions={
              cat?.permiteAgregar && (
                <Can perm="catalogos.editar_protegidos">
                  <Button size="sm" icon="plus" onClick={() => setEditing('nuevo')}>
                    Agregar
                  </Button>
                </Can>
              )
            }
          >
            <ul className="divide-y divide-slate-100">
              {items.data.map((it, i) => (
                <li key={it.id} className="flex items-center gap-2 py-2">
                  <ReorderButtons
                    index={i}
                    total={items.data.length}
                    disabled={reorder.isPending}
                    onMove={(from, to) =>
                      reorder.mutate(
                        moveId(
                          items.data.map((x) => x.id),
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
                    <p className="text-xs text-slate-500">Excel: {it.exportLabel ?? it.label}</p>
                    <EstadoBadges active={it.active} soloHistorico={it.soloHistorico} sistema={it.sistema} />
                  </div>
                  <Can perm="catalogos.editar_protegidos">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="edit"
                      aria-label={`Editar ${it.label}`}
                      onClick={() => setEditing(it)}
                    />
                    {!it.sistema && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirm({ item: it, action: it.active ? 'desactivar' : 'activar' })}
                      >
                        {it.active ? 'Desactivar' : 'Activar'}
                      </Button>
                    )}
                    {!it.sistema && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        aria-label={`Borrar ${it.label}`}
                        onClick={() => setConfirm({ item: it, action: 'borrar' })}
                      />
                    )}
                  </Can>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Page>

      {editing && (
        <ItemDialog
          catalogo={key}
          item={editing === 'nuevo' ? null : editing}
          protegido={protegido}
          esRango={RANGOS.includes(key)}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm
            ? `¿${confirm.action[0]!.toUpperCase()}${confirm.action.slice(1)} "${confirm.item.label}"?`
            : ''
        }
        danger={confirm?.action === 'borrar'}
        requireMotivo={protegido}
        loading={accion.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={(motivo) =>
          confirm && accion.mutate({ ...confirm, motivo }, { onSettled: () => setConfirm(null) })
        }
      >
        {confirm?.action === 'desactivar' && (
          <p>Dejará de ofrecerse en la captura; el histórico conserva el valor.</p>
        )}
        {confirm?.action === 'borrar' && (
          <p>Solo se puede borrar si nunca se usó. Si está en uso, desactívalo.</p>
        )}
      </ConfirmDialog>
    </>
  );
}

function describeImpacto(i: Impacto): string {
  if (!i.atenciones) return 'Este valor no se usa en ninguna atención.';
  const rango = i.desde && i.hasta ? ` (${formatDate(i.desde)} – ${formatDate(i.hasta)})` : '';
  return `Esta etiqueta aparece en ${i.atenciones} atenciones${rango} y en sus reportes.`;
}

function ItemDialog({
  catalogo,
  item,
  protegido,
  esRango,
  onClose,
}: {
  catalogo: CatalogoSistema;
  item: CatalogoItem | null;
  protegido: boolean;
  esRango: boolean;
  onClose: () => void;
}) {
  const { db } = useServices();
  const [code, setCode] = useState('');
  const [label, setLabel] = useState(item?.label ?? '');
  const [exportLabel, setExportLabel] = useState(item?.exportLabel ?? '');
  const [soloHistorico, setSoloHistorico] = useState(item?.soloHistorico ?? false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string>();
  const impacto = useQuery({
    queryKey: [...qk.catalogos, 'impacto', item?.id],
    queryFn: () => impactoItem(db, item!),
    enabled: !!item,
  });
  const save = useServiceMutation(
    (ctx) =>
      item
        ? actualizarItem(ctx, item.id, { label, exportLabel: exportLabel || null, soloHistorico }, motivo)
        : crearItem(
            ctx,
            catalogo,
            { code: code.toUpperCase(), label, exportLabel: exportLabel || undefined },
            motivo,
          ),
    { invalidate: [qk.catalogos], success: 'Guardado', silent: true },
  );
  const cambiaEtiqueta = !!item && label.trim() !== item.label;

  return (
    <Dialog
      open
      onClose={onClose}
      title={item ? `Editar "${item.label}"` : 'Agregar valor'}
      footer={
        <Button
          loading={save.isPending}
          disabled={(protegido && !motivo.trim()) || !label.trim() || (!item && !code.trim())}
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
      {item ? (
        <p className="text-xs text-slate-500">Código: {item.code} (no se puede cambiar)</p>
      ) : (
        <Field label="Código" hint="Mayúsculas, números y guion bajo; no se podrá cambiar">
          {(id) => (
            <TextInput
              id={id}
              value={code}
              maxLength={20}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          )}
        </Field>
      )}
      <Field label="Etiqueta">
        {(id) => (
          <TextInput id={id} value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        )}
      </Field>
      <Field label="Texto en Excel compatible" hint="Cómo aparece en la exportación (p. ej. 1-3 MESES)">
        {(id) => (
          <TextInput
            id={id}
            value={exportLabel}
            maxLength={60}
            onChange={(e) => setExportLabel(e.target.value)}
          />
        )}
      </Field>
      {item && !item.sistema && (
        <Checkbox
          label="Solo histórico"
          description="Visible en reportes, oculto en la captura"
          checked={soloHistorico}
          onChange={setSoloHistorico}
        />
      )}
      {cambiaEtiqueta && impacto.data && (
        <Alert tone="amber" title="Impacto">
          {describeImpacto(impacto.data)}
          {esRango && impacto.data.atenciones > 0 && (
            <p className="mt-1">
              Si cambia el <strong>rango</strong> (no solo la redacción), crea un valor nuevo y desactiva
              este: así el histórico conserva su significado.
            </p>
          )}
        </Alert>
      )}
      {protegido && (
        <Field label="Motivo del cambio" required hint="Queda registrado en la bitácora">
          {(id) => (
            <TextArea id={id} value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
          )}
        </Field>
      )}
    </Dialog>
  );
}
