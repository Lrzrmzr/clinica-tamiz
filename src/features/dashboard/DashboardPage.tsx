import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { diasDesdeUltimoRespaldo } from '@/core/backup/backup.service';
import { Can } from '@/core/auth/session';
import { useActor } from '@/core/auth/session-context';
import { formatMonth, today } from '@/core/utils/dates';
import { weekLabel } from '@/core/utils/weeks';
import { useSettings } from '@/features/catalogos/hooks';
import { weekOptionsFrom } from '@/shared/components/period';
import { Button } from '@/shared/ui/Button';
import { cx } from '@/shared/ui/cx';
import { Alert, Card, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { loadDashboard } from './dashboard.service';

export default function DashboardPage() {
  const navigate = useNavigate();
  const actor = useActor();
  const { db } = useServices();
  const settings = useSettings();
  const weekOptions = weekOptionsFrom(settings.data);
  const data = useQuery({
    queryKey: [...qk.dashboard, weekOptions],
    queryFn: () => loadDashboard(db, weekOptions),
    enabled: settings.isSuccess,
  });
  const respaldo = useQuery({
    queryKey: [...qk.settings, 'respaldo'],
    queryFn: () => diasDesdeUltimoRespaldo(db),
  });
  const recordatorio = Number(settings.data?.['respaldo.recordatorio_dias'] ?? 7);
  const necesitaRespaldo = respaldo.isSuccess && (respaldo.data === null || respaldo.data >= recordatorio);
  const d = data.data;
  const max = d ? Math.max(1, ...d.porDia.map((x) => x.n)) : 1;

  return (
    <>
      <PageHeader
        title={settings.data?.['clinica.nombre'] ?? 'Clínica Tamiz'}
        subtitle={`Hola, ${actor.nombre}`}
      />
      <Page>
        {necesitaRespaldo && (
          <Can perm="respaldos.crear">
            <Alert tone="amber" title="Recordatorio de respaldo">
              {respaldo.data === null
                ? 'Aún no has creado ningún respaldo.'
                : `Tu último respaldo fue hace ${respaldo.data} días.`}{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => navigate('/admin/datos')}
              >
                Crear respaldo
              </button>
            </Alert>
          </Can>
        )}
        {!d ? (
          <Spinner />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: 'Hoy', value: d.hoy },
                { label: 'Esta semana', value: d.semana },
                { label: formatMonth(d.week.month), value: d.mes },
                { label: 'Pendientes', value: d.pendientes, to: '/pendientes', warn: d.pendientes > 0 },
              ].map((k) => (
                <button
                  key={k.label}
                  type="button"
                  disabled={!k.to}
                  onClick={() => k.to && navigate(k.to)}
                  className="rounded-xl bg-white p-3 text-left shadow-sm ring-1 ring-slate-200 enabled:hover:ring-brand-500"
                >
                  <p className="text-xs text-slate-500">{k.label}</p>
                  <p
                    className={cx(
                      'text-3xl font-bold tabular-nums',
                      k.warn ? 'text-amber-600' : 'text-slate-900',
                    )}
                  >
                    {k.value}
                  </p>
                </button>
              ))}
            </div>
            <Card title={weekLabel(d.week)}>
              <div
                className="flex h-36 items-end gap-2"
                role="img"
                aria-label="Atenciones por día de la semana"
              >
                {d.porDia.map((x) => (
                  <div key={x.fecha} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-xs font-semibold text-slate-700 tabular-nums">{x.n || ''}</span>
                    <div
                      className={cx(
                        'w-full rounded-t',
                        x.fecha === today() ? 'bg-brand-700' : 'bg-brand-500/60',
                      )}
                      style={{ height: `${(x.n / max) * 100}px`, minHeight: x.n ? 4 : 1 }}
                    />
                    <span
                      className={cx(
                        'text-xs capitalize',
                        x.fecha === today() ? 'font-bold text-brand-700' : 'text-slate-500',
                      )}
                    >
                      {x.dia}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
        <Card title="Accesos rápidos">
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" icon="plus" onClick={() => navigate('/nueva')}>
              Nueva atención
            </Button>
            <Button size="lg" variant="secondary" icon="chart" onClick={() => navigate('/reportes/r1')}>
              Reporte de la semana
            </Button>
          </div>
        </Card>
      </Page>
    </>
  );
}
