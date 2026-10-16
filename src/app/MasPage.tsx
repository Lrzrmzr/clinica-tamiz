import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Can } from '@/core/auth/session';
import { contarPendientes } from '@/features/pendientes/pendientes.service';
import { Badge, Card, ListLink, Page, PageHeader } from '@/shared/ui/layout';
import { qk } from './query-keys';
import { useServices } from './services-context';

export default function MasPage() {
  const navigate = useNavigate();
  const { db } = useServices();
  const pendientes = useQuery({ queryKey: [...qk.pendientes, 'count'], queryFn: () => contarPendientes(db) });

  return (
    <>
      <PageHeader title="Más" />
      <Page>
        <Card className="divide-y divide-slate-100 p-0">
          <Can perm="pendientes.ver">
            <ListLink
              icon="clock"
              title="Pendientes"
              description="Estudios por completar"
              onClick={() => navigate('/pendientes')}
              badge={pendientes.data ? <Badge tone="amber">{pendientes.data}</Badge> : undefined}
            />
          </Can>
          <Can perm="importacion.ejecutar">
            <ListLink
              icon="upload"
              title="Importar Excel"
              description="Histórico de TABLA MENSUAL"
              onClick={() => navigate('/importar')}
            />
          </Can>
          <Can perm="catalogos.ver">
            <ListLink
              icon="settings"
              title="Administración"
              description="Catálogos, parámetros, datos y seguridad"
              onClick={() => navigate('/admin')}
            />
          </Can>
        </Card>
      </Page>
    </>
  );
}
