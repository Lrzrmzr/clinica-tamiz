import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { autoSnapshot } from '@/core/backup/backup.service';
import { Can } from '@/core/auth/session';
import { AppError, errorMessage } from '@/core/errors/app-error';
import { normalizePersonName } from '@/core/utils/normalize';
import { AltaPediatraDialog, PediatraPicker } from '@/features/pediatras/PediatraPicker';
import {
  actualizarPediatra,
  borrarPediatra,
  fusionarPediatras,
  listPediatras,
  nombreCompleto,
  posiblesDuplicados,
  setPediatraActivo,
  type Pediatra,
  type PediatraConUso,
} from '@/features/pediatras/pediatras.service';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog, Dialog } from '@/shared/ui/Dialog';
import { Field, Select, TextArea, TextInput } from '@/shared/ui/form';
import { Icon } from '@/shared/ui/icons';
import { Alert, Badge, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';

export default function PediatrasAdminPage() {
  const { db } = useServices();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Pediatra | null>(null);
  const [merging, setMerging] = useState<{ origen: Pediatra; destinoId?: string } | null>(null);
  const [alta, setAlta] = useState(false);
  const [borrarP, setBorrarP] = useState<Pediatra | null>(null);
  const list = useQuery({
    queryKey: [...qk.pediatras, 'admin'],
    queryFn: () => listPediatras(db, { incluirInactivos: true }),
  });
  const dups = useQuery({ queryKey: [...qk.pediatras, 'duplicados'], queryFn: () => posiblesDuplicados(db) });
  const filtered = useMemo(() => {
    const n = normalizePersonName(q);
    return (list.data ?? []).filter((p) => !n || normalizePersonName(p.nombre).includes(n));
  }, [list.data, q]);

  const activo = useServiceMutation((ctx, p: PediatraConUso) => setPediatraActivo(ctx, p.id, !p.active), {
    invalidate: [qk.pediatras, qk.catalogos],
  });
  const borrar = useServiceMutation((ctx, p: Pediatra) => borrarPediatra(ctx, p.id), {
    invalidate: [qk.pediatras, qk.catalogos],
    success: 'Pediatra borrado',
  });

  return (
    <>
      <PageHeader
        back="/admin"
        title="Pediatras"
        subtitle={list.data ? `${list.data.length} registros` : undefined}
        actions={
          <Can perm="pediatras.alta_rapida">
            <Button size="sm" icon="plus" onClick={() => setAlta(true)}>
              Agregar
            </Button>
          </Can>
        }
      />
      <Page>
        {!!dups.data?.length && (
          <Card title="Posibles duplicados">
            <ul className="space-y-2 text-sm">
              {dups.data.slice(0, 10).map(({ a, b, score }) => (
                <li
                  key={`${a.id}${b.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2"
                >
                  <span>
                    {nombreCompleto(a)} ≈ {nombreCompleto(b)}{' '}
                    <span className="text-xs text-slate-500">({Math.round(score * 100)}%)</span>
                  </span>
                  <Can perm="pediatras.fusionar">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="merge"
                      onClick={() => setMerging({ origen: a, destinoId: b.id })}
                    >
                      Fusionar
                    </Button>
                  </Can>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <div className="relative mb-3">
            <Icon name="search" className="absolute top-3 left-3 text-slate-400" />
            <TextInput
              aria-label="Buscar"
              placeholder="Buscar…"
              className="pl-10"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {!list.data ? (
            <Spinner />
          ) : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {nombreCompleto(p)} {!p.active && <Badge tone="red">Inactivo</Badge>}{' '}
                      {p.especial && <Badge tone="brand">Especial</Badge>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.atenciones} atenciones{p.notas ? ` · ${p.notas}` : ''}
                    </p>
                  </div>
                  {!p.especial && (
                    <Can perm="catalogos.editar">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="edit"
                        aria-label="Editar"
                        onClick={() => setEditing(p)}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="merge"
                        aria-label="Fusionar"
                        onClick={() => setMerging({ origen: p })}
                      />
                      <Button size="sm" variant="ghost" onClick={() => activo.mutate(p)}>
                        {p.active ? 'Desactivar' : 'Activar'}
                      </Button>
                      {p.atenciones === 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="trash"
                          aria-label="Borrar"
                          onClick={() => setBorrarP(p)}
                        />
                      )}
                    </Can>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Page>

      {editing && <EditDialog p={editing} onClose={() => setEditing(null)} />}
      {merging && (
        <MergeDialog
          origen={merging.origen}
          destinoInicial={merging.destinoId}
          onClose={() => setMerging(null)}
        />
      )}
      <AltaPediatraDialog
        open={alta}
        nombreInicial=""
        onClose={() => setAlta(false)}
        onCreated={() => setAlta(false)}
      />
      <ConfirmDialog
        open={!!borrarP}
        danger
        title={borrarP ? `¿Borrar ${nombreCompleto(borrarP)}?` : ''}
        onCancel={() => setBorrarP(null)}
        onConfirm={() => borrarP && borrar.mutate(borrarP, { onSettled: () => setBorrarP(null) })}
      />
    </>
  );
}

function EditDialog({ p, onClose }: { p: Pediatra; onClose: () => void }) {
  const [titulo, setTitulo] = useState<'Dr' | 'Dra'>(p.titulo ?? 'Dr');
  const [nombre, setNombre] = useState(p.nombre);
  const [telefono, setTelefono] = useState(p.telefono ?? '');
  const [notas, setNotas] = useState(p.notas ?? '');
  const [error, setError] = useState<string>();
  const save = useServiceMutation(
    (ctx) => actualizarPediatra(ctx, p.id, { titulo, nombre, telefono, notas }),
    { invalidate: [qk.pediatras, qk.catalogos], success: 'Pediatra guardado', silent: true },
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Editar pediatra"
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
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <Select
          aria-label="Título"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value as 'Dr' | 'Dra')}
        >
          <option value="Dr">Dr.</option>
          <option value="Dra">Dra.</option>
        </Select>
        <TextInput aria-label="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </div>
      <Field label="Teléfono" hint="10 dígitos (opcional)">
        {(id) => (
          <TextInput
            id={id}
            inputMode="tel"
            maxLength={10}
            value={telefono}
            onChange={(e) => setTelefono(e.target.value.replace(/\D/g, ''))}
          />
        )}
      </Field>
      <Field label="Notas">
        {(id) => (
          <TextArea id={id} value={notas} maxLength={300} onChange={(e) => setNotas(e.target.value)} />
        )}
      </Field>
    </Dialog>
  );
}

function MergeDialog({
  origen,
  destinoInicial,
  onClose,
}: {
  origen: Pediatra;
  destinoInicial?: string;
  onClose: () => void;
}) {
  const [destino, setDestino] = useState<string | undefined>(destinoInicial);
  const merge = useServiceMutation(
    async (ctx) => {
      await autoSnapshot(ctx.db, 'Antes de fusionar pediatras');
      return fusionarPediatras(ctx, origen.id, destino!);
    },
    {
      invalidate: [qk.pediatras, qk.catalogos, ...DATOS_ATENCIONES],
      success: (r) => `Fusionado: ${r.atencionesReasignadas} atenciones reasignadas`,
    },
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Fusionar ${nombreCompleto(origen)}`}
      footer={
        <Button
          disabled={!destino || destino === origen.id}
          loading={merge.isPending}
          onClick={() => merge.mutate(undefined, { onSuccess: onClose })}
        >
          Fusionar
        </Button>
      }
    >
      <p>
        Elige el registro que <strong>queda</strong>. Las atenciones de "{nombreCompleto(origen)}" se
        reasignan, su nombre se guarda como alias para el importador y el registro queda inactivo. Se crea un
        respaldo automático antes.
      </p>
      <PediatraPicker value={destino} onChange={setDestino} />
      {destino === origen.id && <p className="text-sm text-red-600">Elige un pediatra distinto.</p>}
    </Dialog>
  );
}
