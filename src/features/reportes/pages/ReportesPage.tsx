import { useNavigate } from 'react-router-dom';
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
      </Page>
    </>
  );
}
