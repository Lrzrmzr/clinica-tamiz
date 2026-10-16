import { Fragment } from 'react';
import { cx } from '@/shared/ui/cx';
import { Card } from '@/shared/ui/layout';
import type { ReportDocument, ReportSection } from '../engine/types';
import { formatCell, formatDelta } from '../renderers/format';
import { ReportChart } from './ReportChart';

type TableSection = Extract<ReportSection, { kind: 'table' }>;

/** Renderizador de pantalla del ReportDocument (§6.6). */
export function ReportView({ doc }: { doc: ReportDocument }) {
  return (
    <div className="space-y-4">
      {doc.sections.map((s, i) => (
        <Fragment key={i}>
          <Section s={s} />
        </Fragment>
      ))}
    </div>
  );
}

function Section({ s }: { s: ReportSection }) {
  switch (s.kind) {
    case 'kpis':
      return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {s.items.map((k) => {
            const d = formatDelta(k.delta);
            return (
              <div key={k.label} className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs text-slate-500">{k.label}</p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {k.value.toLocaleString('es-MX')}
                </p>
                {d && (
                  <p
                    className={cx(
                      'text-xs font-medium',
                      (k.delta ?? 0) >= 0 ? 'text-green-700' : 'text-red-700',
                    )}
                  >
                    {d} vs mes anterior
                  </p>
                )}
              </div>
            );
          })}
        </div>
      );
    case 'chart':
      return (
        <Card title={s.title}>
          <ReportChart spec={s.spec} />
        </Card>
      );
    case 'table':
      return <ReportTable s={s} />;
    case 'text':
      return <p className="text-sm text-slate-600">{s.text}</p>;
    case 'pagebreak':
      return null;
  }
}

function heat(value: number, max: number): string | undefined {
  if (!max || !value) return undefined;
  const alpha = 0.1 + 0.6 * (value / max);
  return `rgba(15, 118, 110, ${alpha.toFixed(2)})`;
}

export function ReportTable({ s }: { s: TableSection }) {
  const numericKeys = s.columns
    .filter((c) => c.key !== 'label' && c.key !== 'total' && c.format === 'int')
    .map((c) => c.key);
  const max = s.heatmap
    ? Math.max(0, ...s.rows.flatMap((r) => numericKeys.map((k) => Number(r[k] ?? 0))))
    : 0;
  return (
    <Card title={s.title} className="overflow-hidden">
      {s.rows.length === 0 ? (
        <p className="text-sm text-slate-400">Sin registros</p>
      ) : (
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                {s.columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={cx('px-4 py-2 font-medium', c.align === 'right' ? 'text-right' : 'text-left')}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.rows.map((r, i) => (
                <tr key={i}>
                  {s.columns.map((c) => (
                    <td
                      key={c.key}
                      style={
                        s.heatmap && numericKeys.includes(c.key)
                          ? { backgroundColor: heat(Number(r[c.key] ?? 0), max) }
                          : undefined
                      }
                      className={cx(
                        'px-4 py-1.5 tabular-nums',
                        c.align === 'right' ? 'text-right' : 'text-left',
                      )}
                    >
                      {formatCell(r[c.key] ?? null, c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {s.totals && (
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold">
                  {s.columns.map((c) => (
                    <td
                      key={c.key}
                      className={cx(
                        'px-4 py-2 tabular-nums',
                        c.align === 'right' ? 'text-right' : 'text-left',
                      )}
                    >
                      {formatCell(s.totals![c.key] ?? null, c)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Card>
  );
}
