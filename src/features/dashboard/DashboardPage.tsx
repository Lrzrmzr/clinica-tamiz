import { useNavigate } from 'react-router-dom';
import { useActor } from '@/core/auth/session-context';
import { Button } from '@/shared/ui/Button';
import { Card, Page, PageHeader } from '@/shared/ui/layout';
import { useSettings } from '@/features/catalogos/hooks';

export default function DashboardPage() {
  const navigate = useNavigate();
  const actor = useActor();
  const settings = useSettings();
  return (
    <>
      <PageHeader
        title={settings.data?.['clinica.nombre'] ?? 'Clínica Tamiz'}
        subtitle={`Hola, ${actor.nombre}`}
      />
      <Page>
        <Card title="Accesos rápidos">
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" icon="plus" onClick={() => navigate('/nueva')}>
              Nueva atención
            </Button>
            <Button size="lg" variant="secondary" icon="chart" onClick={() => navigate('/reportes')}>
              Reporte semanal
            </Button>
          </div>
        </Card>
      </Page>
    </>
  );
}
