import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { formatDate } from '@/core/utils/dates';
import { useSettings } from '@/features/catalogos/hooks';
import { PeriodPicker } from '@/shared/components/PeriodPicker';
import { currentMonthWeek, rangeOf, weekOptionsFrom, type MonthWeek } from '@/shared/components/period';
import { TextInput } from '@/shared/ui/form';
import { Icon } from '@/shared/ui/icons';
import { Card, EmptyState, Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { listAtenciones, type AtencionResumen } from '../atenciones.repository';

const ICONO_ESTADO = { realizado: '✓', pendiente: '⏳', cancelado: '✕' } as const;

export default function AtencionesPage() {
  const { db } = useServices();
  const navigate = useNavigate();
  const settings = useSettings();
  const weekOpts = weekOptionsFrom(settings.data);
  const [period, setPeriod] = useState<MonthWeek>(() => currentMonthWeek(weekOpts));
  const [folio, setFolio] = useState('');
  const range = rangeOf(period, weekOpts);

  const list = useQuery({
    queryKey: [...qk.atenciones, 'list', range, folio],
    // La búsqueda por folio ignora el periodo: busca en todo el histórico.
    queryFn: () =>
      listAtenciones(db, folio ? { desde: '0000-01-01', hasta: '9999-12-31', folio: Number(folio) } : range),
    enabled: settings.isSuccess,
  });

  return (
    <>
      <PageHeader title="Atenciones" subtitle={list.data ? `${list.data.length} registros` : undefined} />
      <Page>
        <Card className="space-y-2">
          <PeriodPicker value={period} onChange={setPeriod} weekOptions={weekOpts} />
          <div className="relative">
            <Icon name="search" className="absolute top-3 left-3 text-slate-400" />
            <TextInput
              aria-label="Buscar por folio"
              placeholder="Buscar por folio"
              inputMode="numeric"
              className="pl-10"
              value={folio}
              onChange={(e) => setFolio(e.target.value.replace(/\D/g, ''))}
            />
          </div>
        </Card>
        {list.isLoading || !list.data ? (
          <Spinner />
        ) : list.data.length === 0 ? (
          <EmptyState title="Sin atenciones en el periodo" />
        ) : (
          <Card className="overflow-hidden p-0">
            <ul className="divide-y divide-slate-100">
              {list.data.map((a) => (
                <Row key={a.id} a={a} onClick={() => navigate(`/atenciones/${a.id}`)} />
              ))}
            </ul>
          </Card>
        )}
      </Page>
    </>
  );
}

function Row({ a, onClick }: { a: AtencionResumen; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
      >
        <div className="w-16 shrink-0">
          <p className="font-semibold text-slate-800">{a.folio}</p>
          <p className="text-xs text-slate-500">#{a.numero}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-800">{a.paquete}</p>
          <p className="truncate text-xs text-slate-500">
            {formatDate(a.fecha)} · {a.pediatra ?? a.medio}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1 text-xs">
          {a.estudios.map((e) => (
            <span
              key={e.code}
              title={`${e.code}: ${e.estado}`}
              className={
                e.estado === 'pendiente'
                  ? 'rounded bg-amber-100 px-1 text-amber-800'
                  : e.estado === 'cancelado'
                    ? 'rounded bg-slate-200 px-1 text-slate-500 line-through'
                    : 'rounded bg-green-50 px-1 text-green-800'
              }
            >
              {ICONO_ESTADO[e.estado]} {e.code}
            </span>
          ))}
        </div>
      </button>
    </li>
  );
}
