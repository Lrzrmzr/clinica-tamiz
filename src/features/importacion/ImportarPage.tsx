import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { autoSnapshot } from '@/core/backup/backup.service';
import { errorMessage } from '@/core/errors/app-error';
import { formatDate } from '@/core/utils/dates';
import { splitDoctorName } from '@/core/utils/normalize';
import { useCatalogos } from '@/features/catalogos/hooks';
import type { CatalogSnapshot } from '@/features/catalogos/snapshot';
import { PediatraPicker } from '@/features/pediatras/PediatraPicker';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { cx } from '@/shared/ui/cx';
import { ChoiceGroup, Select, TextInput } from '@/shared/ui/form';
import { Alert, Badge, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import {
  analizarArchivo,
  asignarAlias,
  crearPediatraDesdeAlias,
  estadoFila,
  importar,
  type Analisis,
  type DesconocidoAgrupado,
  type ResultadoImportacion,
} from './importacion.service';
import type { CampoAlias } from './mapper';

const PASOS = ['Archivo', 'Revisión', 'Confirmar'] as const;

const CAMPO_LABEL: Record<CampoAlias, string> = {
  genero: 'Género',
  rango_edad_paciente: 'Edad del bebé',
  rango_edad_padres: 'Edad de padres',
  escolaridad: 'Escolaridad',
  institucion: 'Institución',
  paquete: 'Paquete',
  medio: 'Medio de referencia',
  pediatra: 'Pediatra',
};

/** Asistente de importación del histórico (§7). */
export default function ImportarPage() {
  const { db } = useServices();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const catalogos = useCatalogos();
  const [paso, setPaso] = useState(0);
  const [file, setFile] = useState<{ name: string; data: Uint8Array } | null>(null);
  const [analisis, setAnalisis] = useState<Analisis | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [modo, setModo] = useState<'omitir' | 'actualizar'>('omitir');
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);

  const analizar = async (f = file) => {
    if (!f) return;
    setBusy(true);
    setError(undefined);
    try {
      setAnalisis(await analizarArchivo(db, f.data, f.name));
      setPaso(1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const ejecutar = useServiceMutation(
    (ctx, a: Analisis) =>
      importar(ctx, a, {
        existentes: modo,
        antes: async () => void (await autoSnapshot(ctx.db, `Antes de importar ${a.archivo}`)),
      }),
    { invalidate: [...DATOS_ATENCIONES, qk.settings, qk.pediatras] },
  );

  return (
    <>
      <PageHeader back="/mas" title="Importar Excel" subtitle={file?.name} />
      <Page>
        <ol className="flex gap-2 text-xs">
          {PASOS.map((p, i) => (
            <li
              key={p}
              className={cx(
                'flex-1 rounded-full px-3 py-1 text-center font-medium',
                i === paso
                  ? 'bg-brand-700 text-white'
                  : i < paso
                    ? 'bg-brand-100 text-brand-800'
                    : 'bg-slate-200 text-slate-500',
              )}
            >
              {i + 1}. {p}
            </li>
          ))}
        </ol>
        {error && <Alert>{error}</Alert>}

        {paso === 0 && (
          <Card title="Selecciona el archivo">
            <p className="mb-3 text-sm text-slate-600">
              Archivos TABLA MENSUAL (.xlsx). Se leen todas las hojas; las tablas dinámicas se ignoran. Nada
              se guarda hasta confirmar.
            </p>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label="Archivo de Excel"
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-700 file:px-4 file:py-2 file:text-white"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const next = { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
                setFile(next);
                void analizar(next);
              }}
            />
            {busy && <Spinner label="Analizando…" />}
          </Card>
        )}

        {paso === 1 && analisis && catalogos.data && (
          <Revision
            a={analisis}
            s={catalogos.data}
            onReanalizar={() => analizar()}
            onContinuar={() => setPaso(2)}
          />
        )}

        {paso === 2 && analisis && (
          <Card title="Confirmar importación">
            {resultado ? (
              <div className="space-y-3">
                <Alert tone="brand" title="Importación terminada">
                  {resultado.insertados} nuevas · {resultado.actualizados} actualizadas · {resultado.omitidos}{' '}
                  omitidas · {resultado.rechazados} con errores (no importadas)
                </Alert>
                <div className="flex gap-2">
                  <Button onClick={() => navigate('/atenciones')}>Ver atenciones</Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setPaso(0);
                      setFile(null);
                      setAnalisis(null);
                      setResultado(null);
                    }}
                  >
                    Importar otro archivo
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <p>
                  Se importarán <strong>{analisis.resumen.validas}</strong> filas en una sola operación. Antes
                  se crea un respaldo automático.
                </p>
                {analisis.resumen.existentes > 0 && (
                  <div className="space-y-2">
                    <p>{analisis.resumen.existentes} folios ya existen en la base:</p>
                    <ChoiceGroup
                      name="existentes"
                      columns={2}
                      value={modo}
                      onChange={setModo}
                      options={[
                        { value: 'omitir', label: 'Omitirlos' },
                        { value: 'actualizar', label: 'Actualizarlos' },
                      ]}
                    />
                    <p className="text-xs text-slate-500">
                      Las atenciones capturadas en la app nunca se sobrescriben.
                    </p>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setPaso(1)}>
                    Regresar
                  </Button>
                  <Button
                    loading={ejecutar.isPending}
                    onClick={() =>
                      ejecutar.mutate(analisis, {
                        onSuccess: async (r) => {
                          setResultado(r);
                          await qc.invalidateQueries({ queryKey: qk.catalogos });
                        },
                      })
                    }
                  >
                    Importar
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </Page>
    </>
  );
}

type Filtro = 'todas' | 'advertencia' | 'error' | 'desconocido';

function Revision({
  a,
  s,
  onReanalizar,
  onContinuar,
}: {
  a: Analisis;
  s: CatalogSnapshot;
  onReanalizar: () => void;
  onContinuar: () => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>(a.desconocidos.length ? 'desconocido' : 'todas');
  const filas = useMemo(
    () => a.filas.filter((f) => filtro === 'todas' || estadoFila(f) === filtro),
    [a.filas, filtro],
  );
  const r = a.resumen;
  return (
    <>
      <Card title="Detección">
        <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {a.hojas.map((h) => (
            <li key={h.nombre} className="rounded-lg bg-slate-50 p-2">
              <p className="font-medium">{h.nombre}</p>
              <p className="text-slate-500">
                {h.filas} filas · {h.formato} col.
              </p>
            </li>
          ))}
        </ul>
        {a.ignoradas.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">Hojas ignoradas: {a.ignoradas.join(', ')}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Badge tone="green">✅ {r.validas - r.conAdvertencias} válidas</Badge>
          <Badge tone="amber">⚠️ {r.conAdvertencias} con advertencias</Badge>
          <Badge tone="red">❌ {r.conErrores} con errores</Badge>
          {r.pendientesDeResolver > 0 && <Badge tone="brand">❓ {r.pendientesDeResolver} por resolver</Badge>}
          {r.existentes > 0 && <Badge>{r.existentes} folios ya existen</Badge>}
        </div>
      </Card>

      {a.incompletas.length > 0 && (
        <Alert tone="amber" title={`${a.incompletas.length} filas incompletas no se importarán`}>
          {a.incompletas
            .map((i) => `${i.hoja} fila ${i.fila}${i.folio ? ` (folio ${i.folio})` : ''}`)
            .join(' · ')}
          <p className="mt-1 text-xs">
            Si alguna es un registro real, captúralo manualmente en "Nueva atención".
          </p>
        </Alert>
      )}

      {a.desconocidos.length > 0 && (
        <Card title="Valores desconocidos">
          <p className="mb-3 text-sm text-slate-600">
            Asigna cada texto a un valor existente (o crea un pediatra). La asignación se guarda y no se
            vuelve a preguntar.
          </p>
          <ul className="space-y-3">
            {a.desconocidos.map((d) => (
              <ResolverDesconocido key={`${d.campo}|${d.valorNorm}`} d={d} s={s} onResuelto={onReanalizar} />
            ))}
          </ul>
        </Card>
      )}

      <Card
        title="Filas"
        actions={
          <Select
            aria-label="Filtrar filas"
            className="w-auto"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as Filtro)}
          >
            <option value="todas">Todas ({a.filas.length})</option>
            <option value="advertencia">Con advertencias</option>
            <option value="error">Con errores</option>
            <option value="desconocido">Por resolver</option>
          </Select>
        }
      >
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto text-sm">
          {filas.slice(0, 300).map((f) => {
            const e = estadoFila(f);
            return (
              <li key={f.ref} className="py-2">
                <p className="font-medium">
                  {e === 'ok' ? '✅' : e === 'advertencia' ? '⚠️' : e === 'error' ? '❌' : '❓'} Folio{' '}
                  {f.folio ?? '—'} · {f.fecha ? formatDate(f.fecha) : 'sin fecha'}{' '}
                  <span className="font-normal text-slate-500">
                    ({f.hoja}, fila {f.fila})
                  </span>
                </p>
                {f.problemas.map((p, i) => (
                  <p key={i} className={p.nivel === 'error' ? 'text-red-700' : 'text-amber-800'}>
                    {p.mensaje}
                  </p>
                ))}
                {f.desconocidos.map((d, i) => (
                  <p key={`d${i}`} className="text-brand-800">
                    {CAMPO_LABEL[d.campo]} desconocido: "{d.original}"
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="flex justify-end">
        <Button disabled={!r.validas} onClick={onContinuar}>
          Continuar con {r.validas} filas
        </Button>
      </div>
    </>
  );
}

function ResolverDesconocido({
  d,
  s,
  onResuelto,
}: {
  d: DesconocidoAgrupado;
  s: CatalogSnapshot;
  onResuelto: () => void;
}) {
  const [valor, setValor] = useState<string>();
  const [crear, setCrear] = useState(false);
  const sugerido = splitDoctorName(d.original);
  const [titulo, setTitulo] = useState<'Dr' | 'Dra'>(sugerido.titulo ?? 'Dr');
  const [nombre, setNombre] = useState(
    sugerido.nombreNorm.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()),
  );
  const asignar = useServiceMutation((ctx, id: string) => asignarAlias(ctx, d.campo, d.valorNorm, id), {
    invalidate: [qk.catalogos],
  });
  const crearPed = useServiceMutation(
    (ctx, _: void) => crearPediatraDesdeAlias(ctx, d.valorNorm, titulo, nombre),
    {
      invalidate: [qk.pediatras, qk.catalogos],
    },
  );

  const opciones = (() => {
    switch (d.campo) {
      case 'paquete':
        return s.paquetes.map((p) => ({ id: p.id, label: p.label }));
      case 'medio':
        return s.medios.map((m) => ({ id: m.id, label: m.label }));
      case 'pediatra':
        return [];
      default:
        return s.porCatalogo[d.campo].map((i) => ({ id: i.id, label: i.label }));
    }
  })();

  return (
    <li className="rounded-lg p-3 ring-1 ring-slate-200">
      <p className="mb-2 text-sm">
        <Badge tone="brand">{CAMPO_LABEL[d.campo]}</Badge> <strong>"{d.original}"</strong>{' '}
        <span className="text-slate-500">
          aparece {d.veces} {d.veces === 1 ? 'vez' : 'veces'}
        </span>
      </p>
      {d.campo === 'pediatra' ? (
        crear ? (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Título"
              className="w-24"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value as 'Dr' | 'Dra')}
            >
              <option value="Dr">Dr.</option>
              <option value="Dra">Dra.</option>
            </Select>
            <TextInput
              aria-label="Nombre"
              className="flex-1"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
            <Button
              size="sm"
              loading={crearPed.isPending}
              onClick={() => crearPed.mutate(undefined, { onSuccess: onResuelto })}
            >
              Crear
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCrear(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <PediatraPicker value={valor} onChange={setValor} />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={!valor}
                loading={asignar.isPending}
                onClick={() => asignar.mutate(valor!, { onSuccess: onResuelto })}
              >
                Asignar
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setCrear(true)}>
                Es un pediatra nuevo
              </Button>
            </div>
          </div>
        )
      ) : (
        <div className="flex gap-2">
          <Select
            aria-label="Asignar a"
            value={valor ?? ''}
            onChange={(e) => setValor(e.target.value || undefined)}
          >
            <option value="">Selecciona…</option>
            {opciones.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
          <Button
            disabled={!valor}
            loading={asignar.isPending}
            onClick={() => asignar.mutate(valor!, { onSuccess: onResuelto })}
          >
            Asignar
          </Button>
        </div>
      )}
    </li>
  );
}
