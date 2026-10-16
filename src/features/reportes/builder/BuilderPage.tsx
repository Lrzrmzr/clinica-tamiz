import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { errorMessage } from '@/core/errors/app-error';
import { useCatalogos, useSettings } from '@/features/catalogos/hooks';
import { weekOptionsFrom } from '@/shared/components/period';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Field, Select, TextInput } from '@/shared/ui/form';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { ExportBar } from '../components/ExportBar';
import { PeriodControls } from '../components/PeriodControls';
import { initialPeriod, resolvePeriod } from '../components/period-state';
import { ReportView } from '../components/ReportView';
import { DIMENSIONS, METRICS, type DimensionKey, type MetricKey } from '../engine/dimensions';
import type { FactFilter } from '../engine/facts';
import {
  buildCustomReport,
  deleteSavedReport,
  listSavedReports,
  saveReport,
  type BuilderConfig,
} from './builder';

const DIM_OPTIONS = Object.entries(DIMENSIONS) as [DimensionKey, { label: string }][];

/** Constructor de tablas cruzadas (§6.3): cualquier par de dimensiones con filtros. */
export default function BuilderPage() {
  const { db } = useServices();
  const settings = useSettings();
  const catalogos = useCatalogos();
  const weekOptions = weekOptionsFrom(settings.data);
  const [period, setPeriod] = useState(() => initialPeriod('mes', weekOptions));
  const [config, setConfig] = useState<BuilderConfig>({
    filas: 'paquete',
    columnas: 'semana',
    metrica: 'atenciones',
    filtros: {},
    orden: 'catalogo',
  });
  const [saveOpen, setSaveOpen] = useState(false);
  const [nombre, setNombre] = useState('');
  const p = resolvePeriod(period, weekOptions);

  const doc = useQuery({
    queryKey: [...qk.reportes, 'builder', config, p.desde, p.hasta],
    queryFn: () => buildCustomReport(db, weekOptions, config, p),
    enabled: settings.isSuccess,
  });
  const favoritos = useQuery({
    queryKey: [...qk.reportes, 'favoritos'],
    queryFn: () => listSavedReports(db),
  });
  const guardar = useServiceMutation((ctx, n: string) => saveReport(ctx, n, config), {
    invalidate: [qk.reportes],
    success: 'Reporte guardado en favoritos',
  });
  const borrar = useServiceMutation((ctx, id: string) => deleteSavedReport(ctx, id), {
    invalidate: [qk.reportes],
  });

  const set = <K extends keyof BuilderConfig>(k: K, v: BuilderConfig[K]) =>
    setConfig((c) => ({ ...c, [k]: v }));
  const setFiltro = (k: keyof FactFilter, id: string) =>
    setConfig((c) => ({ ...c, filtros: { ...c.filtros, [k]: id ? [id] : undefined } }));

  const s = catalogos.data;
  const filtros: { key: keyof FactFilter; label: string; options: { id: string; label: string }[] }[] = s
    ? [
        { key: 'paqueteIds', label: 'Paquete', options: s.paquetes },
        { key: 'medioIds', label: 'Medio', options: s.medios },
        { key: 'institucionIds', label: 'Institución', options: s.porCatalogo.institucion },
        { key: 'generoIds', label: 'Género', options: s.porCatalogo.genero },
      ]
    : [];

  return (
    <>
      <PageHeader back="/reportes" title="Constructor de reportes" subtitle={p.label} />
      <Page>
        {!!favoritos.data?.length && (
          <Card title="Favoritos">
            <ul className="flex flex-wrap gap-2">
              {favoritos.data.map((f) => (
                <li key={f.id} className="flex items-center rounded-full bg-brand-50 ring-1 ring-brand-100">
                  <button
                    type="button"
                    className="px-3 py-1 text-sm text-brand-800"
                    onClick={() => setConfig(f.config)}
                  >
                    {f.nombre}
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar ${f.nombre}`}
                    className="pr-2 text-slate-400 hover:text-red-600"
                    onClick={() => borrar.mutate(f.id)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Filas">
              {(id) => (
                <Select
                  id={id}
                  value={config.filas}
                  onChange={(e) => set('filas', e.target.value as DimensionKey)}
                >
                  {DIM_OPTIONS.map(([k, d]) => (
                    <option key={k} value={k}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Columnas">
              {(id) => (
                <Select
                  id={id}
                  value={config.columnas ?? ''}
                  onChange={(e) => set('columnas', (e.target.value || null) as DimensionKey | null)}
                >
                  <option value="">(ninguna)</option>
                  {DIM_OPTIONS.filter(([k]) => k !== config.filas).map(([k, d]) => (
                    <option key={k} value={k}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Métrica">
              {(id) => (
                <Select
                  id={id}
                  value={config.metrica}
                  onChange={(e) => set('metrica', e.target.value as MetricKey)}
                >
                  {Object.entries(METRICS).map(([k, m]) => (
                    <option key={k} value={k}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {filtros.map((f) => (
              <Field key={f.key} label={f.label}>
                {(id) => (
                  <Select
                    id={id}
                    value={config.filtros[f.key]?.[0] ?? ''}
                    onChange={(e) => setFiltro(f.key, e.target.value)}
                  >
                    <option value="">Todos</option>
                    {f.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ))}
          </div>
          <PeriodControls
            value={period}
            onChange={setPeriod}
            modes={['mes', 'semana', 'rango']}
            weekOptions={weekOptions}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Orden"
              className="w-auto"
              value={config.orden}
              onChange={(e) => set('orden', e.target.value as BuilderConfig['orden'])}
            >
              <option value="catalogo">Orden del catálogo</option>
              <option value="total">Mayor a menor</option>
            </Select>
            <Button variant="secondary" icon="plus" onClick={() => setSaveOpen(true)}>
              Guardar como favorito
            </Button>
          </div>
        </Card>

        {doc.error ? (
          <Alert>{errorMessage(doc.error)}</Alert>
        ) : !doc.data ? (
          <Spinner />
        ) : (
          <>
            <ExportBar doc={doc.data} />
            <ReportView doc={doc.data} />
          </>
        )}
      </Page>

      <Dialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Guardar como favorito"
        footer={
          <Button
            loading={guardar.isPending}
            disabled={!nombre.trim()}
            onClick={() => guardar.mutate(nombre, { onSuccess: () => setSaveOpen(false) })}
          >
            Guardar
          </Button>
        }
      >
        <Field label="Nombre" hint="Si ya existe un favorito con ese nombre, se actualiza">
          {(id) => (
            <TextInput id={id} value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} />
          )}
        </Field>
      </Dialog>
    </>
  );
}
