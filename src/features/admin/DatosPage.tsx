import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import {
  crearRespaldo,
  diasDesdeUltimoRespaldo,
  purgarEliminados,
  restaurarRespaldo,
  restaurarSnapshot,
} from '@/core/backup/backup.service';
import { exportarConfiguracion, importarConfiguracion } from '@/core/backup/config-transfer';
import { snapshots } from '@/core/backup/snapshots';
import { Can } from '@/core/auth/session';
import type { DatabaseAdapter } from '@/core/db/adapter';
import { errorMessage } from '@/core/errors/app-error';
import { formatDateTime, today } from '@/core/utils/dates';
import { useSaveFile } from '@/shared/hooks/useSaveFile';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog, Dialog } from '@/shared/ui/Dialog';
import { Field, TextInput } from '@/shared/ui/form';
import { Alert, Card, Page, PageHeader } from '@/shared/ui/layout';
import { useToast } from '@/shared/ui/toast-context';

/**
 * Tras restaurar, el actor y las cachés cambian: se reinicia la app, no sin
 * antes terminar de guardar la base (en web, recargar antes la perdería).
 */
async function reiniciar(db: DatabaseAdapter) {
  await db.flush?.();
  window.location.reload();
}

export default function DatosPage() {
  const { db } = useServices();
  const navigate = useNavigate();
  const toast = useToast();
  const saveFile = useSaveFile();
  const [respaldo, setRespaldo] = useState<'crear' | 'restaurar' | null>(null);
  const [purgar, setPurgar] = useState(false);
  const [snapId, setSnapId] = useState<string | null>(null);
  const dias = useQuery({
    queryKey: [...qk.settings, 'respaldo'],
    queryFn: () => diasDesdeUltimoRespaldo(db),
  });
  const snaps = useQuery({ queryKey: ['snapshots'], queryFn: () => snapshots.get().list() });
  const eliminadas = useQuery({
    queryKey: [...qk.atenciones, 'eliminadas'],
    queryFn: async () =>
      (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM atenciones WHERE deleted_at IS NOT NULL'))!.n,
  });

  const purga = useServiceMutation((ctx) => purgarEliminados(ctx), {
    invalidate: DATOS_ATENCIONES,
    success: (n) => `${n} registros eliminados definitivamente`,
  });
  const restoreSnap = useServiceMutation((ctx, id: string) => restaurarSnapshot(ctx, id), {});
  const importConfig = useServiceMutation((ctx, raw: unknown) => importarConfiguracion(ctx, raw), {
    invalidate: [qk.catalogos, qk.settings, qk.pediatras],
    success: (r) =>
      `Configuración importada: ${r.catalogoItems} valores, ${r.paquetes} paquetes, ${r.pediatras} pediatras`,
  });

  return (
    <>
      <PageHeader back="/admin" title="Datos" />
      <Page>
        <Card title="Respaldos cifrados">
          <p className="mb-3 text-sm text-slate-600">
            {dias.data === null || dias.data === undefined
              ? 'Aún no se ha creado ningún respaldo.'
              : `Último respaldo hace ${dias.data} días.`}{' '}
            El respaldo se cifra con una contraseña; sin ella no se puede recuperar.
          </p>
          <div className="flex flex-wrap gap-2">
            <Can perm="respaldos.crear">
              <Button icon="download" onClick={() => setRespaldo('crear')}>
                Crear respaldo
              </Button>
            </Can>
            <Can perm="respaldos.restaurar">
              <Button variant="secondary" icon="upload" onClick={() => setRespaldo('restaurar')}>
                Restaurar respaldo
              </Button>
            </Can>
          </div>
        </Card>

        {!!snaps.data?.length && (
          <Card title="Respaldos automáticos">
            <p className="mb-2 text-xs text-slate-500">
              Se crean antes de importar, fusionar, restaurar o purgar. Se guardan los últimos 5.
            </p>
            <ul className="divide-y divide-slate-100 text-sm">
              {snaps.data.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {s.motivo}
                    <span className="block text-xs text-slate-500">
                      {formatDateTime(s.createdAt)} · {(s.size / 1024).toFixed(0)} KB
                    </span>
                  </span>
                  <Can perm="respaldos.restaurar">
                    <Button size="sm" variant="secondary" onClick={() => setSnapId(s.id)}>
                      Restaurar
                    </Button>
                  </Can>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card title="Configuración">
          <p className="mb-3 text-sm text-slate-600">
            Catálogos, pediatras, alias y parámetros en JSON, sin datos de pacientes. Sirve para llevarla a
            otro dispositivo o revertir cambios.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon="download"
              onClick={() =>
                void saveFile(async () => ({
                  name: `configuracion-clinica-${today()}.json`,
                  mime: 'application/json',
                  data: JSON.stringify(await exportarConfiguracion(db), null, 2),
                }))
              }
            >
              Exportar configuración
            </Button>
            <Can perm="catalogos.editar_protegidos">
              <label className="inline-flex cursor-pointer items-center rounded-lg px-4 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">
                Importar configuración
                <input
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      importConfig.mutate(JSON.parse(await f.text()));
                    } catch {
                      toast.error('El archivo no es un JSON válido');
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </Can>
          </div>
        </Card>

        <Card title="Otros">
          <div className="flex flex-wrap gap-2">
            <Can perm="importacion.ejecutar">
              <Button variant="secondary" icon="upload" onClick={() => navigate('/importar')}>
                Importar Excel
              </Button>
            </Can>
            <Can perm="datos.purgar">
              <Button
                variant="danger"
                icon="trash"
                disabled={!eliminadas.data}
                onClick={() => setPurgar(true)}
              >
                Purgar eliminados ({eliminadas.data ?? 0})
              </Button>
            </Can>
          </div>
        </Card>
      </Page>

      {respaldo && <RespaldoDialog modo={respaldo} onClose={() => setRespaldo(null)} />}
      <ConfirmDialog
        open={purgar}
        danger
        title="¿Borrar definitivamente las atenciones eliminadas?"
        confirmLabel="Purgar"
        loading={purga.isPending}
        onCancel={() => setPurgar(false)}
        onConfirm={() => purga.mutate(undefined, { onSettled: () => setPurgar(false) })}
      >
        <p>
          {eliminadas.data} atenciones dejarán de poder restaurarse. Antes se crea un respaldo automático.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!snapId}
        danger
        title="¿Restaurar este respaldo automático?"
        confirmLabel="Restaurar"
        loading={restoreSnap.isPending}
        onCancel={() => setSnapId(null)}
        onConfirm={() =>
          snapId &&
          restoreSnap.mutate(snapId, {
            onSuccess: () => void reiniciar(db),
            onSettled: () => setSnapId(null),
          })
        }
      >
        <p>
          La base volverá a ese momento. Lo capturado después se perderá (se respalda antes por si acaso).
        </p>
      </ConfirmDialog>
    </>
  );
}

function RespaldoDialog({ modo, onClose }: { modo: 'crear' | 'restaurar'; onClose: () => void }) {
  const { db } = useServices();
  const saveFile = useSaveFile();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [file, setFile] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string>();
  const crear = useServiceMutation((ctx) => crearRespaldo(ctx, password), {
    invalidate: [qk.settings],
    silent: true,
  });
  const restaurar = useServiceMutation((ctx) => restaurarRespaldo(ctx, file!, password), { silent: true });
  const busy = crear.isPending || restaurar.isPending;
  const valid = modo === 'crear' ? password.length >= 8 && password === confirm : !!file && !!password;

  const run = () => {
    setError(undefined);
    if (modo === 'crear') {
      crear.mutate(undefined, {
        onSuccess: async (data) => {
          const r = await saveFile({
            name: `respaldo-clinica-${today()}.ctbk`,
            mime: 'application/octet-stream',
            data,
          });
          // Si se canceló "Guardar como" o falló, el diálogo sigue abierto para reintentar.
          if (r === 'saved' || r === 'downloaded') onClose();
        },
        onError: (e) => setError(errorMessage(e)),
      });
    } else {
      restaurar.mutate(undefined, {
        onSuccess: () => void reiniciar(db),
        onError: (e) => setError(errorMessage(e)),
      });
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={modo === 'crear' ? 'Crear respaldo cifrado' : 'Restaurar respaldo'}
      footer={
        <Button
          variant={modo === 'restaurar' ? 'danger' : 'primary'}
          disabled={!valid}
          loading={busy}
          onClick={run}
        >
          {modo === 'crear' ? 'Crear y guardar' : 'Restaurar'}
        </Button>
      }
    >
      {error && <Alert>{error}</Alert>}
      {modo === 'restaurar' && (
        <>
          <Alert tone="amber">
            La base actual se reemplaza por la del respaldo (antes se guarda un respaldo automático).
          </Alert>
          <input
            type="file"
            accept=".ctbk,application/octet-stream"
            aria-label="Archivo de respaldo"
            className="text-sm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              setFile(f ? new Uint8Array(await f.arrayBuffer()) : null);
            }}
          />
        </>
      )}
      <Field
        label="Contraseña"
        hint={modo === 'crear' ? 'Mínimo 8 caracteres. Guárdala en un lugar seguro.' : undefined}
      >
        {(id) => (
          <TextInput
            id={id}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
      {modo === 'crear' && (
        <Field
          label="Confirmar contraseña"
          error={confirm && confirm !== password ? 'No coincide' : undefined}
        >
          {(id) => (
            <TextInput
              id={id}
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          )}
        </Field>
      )}
    </Dialog>
  );
}
