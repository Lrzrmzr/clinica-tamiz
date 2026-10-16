import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { useSettings } from '@/features/catalogos/hooks';
import { weekOptionsFrom } from '@/shared/components/period';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { errorMessage } from '@/core/errors/app-error';
import { PeriodControls } from '../components/PeriodControls';
import { initialPeriod, resolvePeriod, type PeriodMode } from '../components/period-state';
import { ExportBar } from '../components/ExportBar';
import { ReportView } from '../components/ReportView';
import { getReport } from '../definitions';
import type { ReportDefinition } from '../engine/registry';

function modesFor(def: ReportDefinition): PeriodMode[] {
  if (def.periodo === 'mes') return ['mes'];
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

  const doc = useQuery({
    queryKey: [...qk.reportes, def.id, p.desde, p.hasta],
    queryFn: () => def.build({ db, weekOptions }, { desde: p.desde, hasta: p.hasta, periodoLabel: p.label }),
  });

  return (
    <>
      <PageHeader back="/reportes" title={def.nombre} subtitle={p.label} />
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
            <ExportBar doc={doc.data} />
            <ReportView doc={doc.data} />
          </>
        )}
      </Page>
    </>
  );
}
