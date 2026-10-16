import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { formatDate, today } from '@/core/utils/dates';
import { useSettings } from '@/features/catalogos/hooks';
import { weekOptionsFrom } from '@/shared/components/period';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { errorMessage } from '@/core/errors/app-error';
import { PeriodControls } from '../components/PeriodControls';
import { initialPeriod, previousPeriod, resolvePeriod, type PeriodMode } from '../components/period-state';
import { safeFileName } from '@/core/platform/file-output';
import { ExportBar, type ExtraExport } from '../components/ExportBar';
import type { ReportDocument } from '../engine/types';
import { ReportView } from '../components/ReportView';
import { getReport } from '../definitions';
import type { ReportDefinition } from '../engine/registry';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function modesFor(def: ReportDefinition): PeriodMode[] {
  if (def.id === 'r2') return ['mes'];
  if (def.periodo === 'ninguno') return ['mes'];
  if (def.periodo === 'semana') return ['semana', 'mes', 'rango'];
  return ['mes', 'semana', 'rango'];
}

export default function ReportePage() {
  const { id = '' } = useParams();
  const def = getReport(id);
  const settings = useSettings();
  if (!def) return <Navigate to="/reportes" replace />;
  if (!settings.data) return <Spinner />;
  return <ReportScreen key={def.id} def={def} settings={settings.data} />;
}

function ReportScreen({ def, settings }: { def: ReportDefinition; settings: Record<string, string> }) {
  const { db } = useServices();
  const weekOptions = weekOptionsFrom(settings);
  const modes = modesFor(def);
  const [period, setPeriod] = useState(() => initialPeriod(modes[0]!, weekOptions));
  const p = resolvePeriod(period, weekOptions);
  const prev = def.periodo === 'comparativo' ? previousPeriod(period, weekOptions) : undefined;
  const periodoLabel = def.periodo === 'ninguno' ? `Al ${formatDate(today())}` : p.label;

  const doc = useQuery({
    queryKey: [...qk.reportes, def.id, p.desde, p.hasta, prev?.desde],
    queryFn: () =>
      def.build(
        { db, weekOptions },
        {
          desde: p.desde,
          hasta: p.hasta,
          periodoLabel,
          comparar: prev && { desde: prev.desde, hasta: prev.hasta, periodoLabel: prev.label },
        },
      ),
  });

  const extras = (d: ReportDocument): ExtraExport[] => {
    const base = `${d.title} ${d.subtitle}`;
    return [
      {
        label: 'Excel',
        build: async () => {
          const { reportToXlsx } = await import('../renderers/tabular');
          return { name: safeFileName(base, 'xlsx'), mime: XLSX_MIME, data: reportToXlsx(d) };
        },
      },
      {
        label: 'CSV',
        build: async () => {
          const { reportToCsv } = await import('../renderers/tabular');
          return { name: safeFileName(base, 'csv'), mime: 'text/csv;charset=utf-8', data: reportToCsv(d) };
        },
      },
      {
        label: 'Excel compatible',
        build: async () => {
          const [{ loadFacts }, x] = await Promise.all([
            import('../engine/facts'),
            import('../export/excel-compat'),
          ]);
          const facts = await loadFacts(db, p.desde, p.hasta);
          const wb = x.buildCompatWorkbook(
            facts,
            {
              incluirConteo: settings['reportes.excel_incluir_conteo'] !== '0',
              indicadores: settings['reportes.excel_indicadores'] === 'realizado' ? 'realizado' : 'incluido',
            },
            weekOptions,
          );
          return {
            name: safeFileName(`TABLA MENSUAL ${p.label}`, 'xlsx'),
            mime: XLSX_MIME,
            data: x.workbookBytes(wb),
          };
        },
      },
    ];
  };

  return (
    <>
      <PageHeader
        back="/reportes"
        title={def.nombre}
        subtitle={prev ? `${p.label} vs ${prev.label}` : periodoLabel}
      />
      <Page>
        {def.periodo !== 'ninguno' && (
          <Card>
            <PeriodControls value={period} onChange={setPeriod} modes={modes} weekOptions={weekOptions} />
          </Card>
        )}
        {doc.error ? (
          <Alert>{errorMessage(doc.error)}</Alert>
        ) : !doc.data ? (
          <Spinner />
        ) : (
          <>
            <ExportBar doc={doc.data} extras={extras(doc.data)} />
            <ReportView doc={doc.data} />
          </>
        )}
      </Page>
    </>
  );
}
