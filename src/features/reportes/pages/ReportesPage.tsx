import { useNavigate } from 'react-router-dom';
import { Can } from '@/core/auth/session';
import { Card, ListLink, Page, PageHeader } from '@/shared/ui/layout';
import { REPORTS } from '../definitions';

export default function ReportesPage() {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="Reportes" />
      <Page>
        <Card className="divide-y divide-slate-100 p-0">
          {REPORTS.map((r) => (
            <ListLink
              key={r.id}
              icon="chart"
              title={`${r.id.toUpperCase()} · ${r.nombre}`}
              description={r.descripcion}
              onClick={() => navigate(`/reportes/${r.id}`)}
            />
          ))}
        </Card>
        <Can perm="reportes.constructor">
          <Card className="p-0">
            <ListLink
              icon="settings"
              title="Constructor de reportes"
              description="Cruza cualquier par de campos con filtros y guarda favoritos"
              onClick={() => navigate('/reportes/constructor')}
            />
          </Card>
        </Can>
      </Page>
    </>
  );
}
