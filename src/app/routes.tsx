import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createHashRouter, Navigate } from 'react-router-dom';
import type { Permission } from '@/core/auth/permissions';
import { RequirePerm } from '@/core/auth/session';
import { Spinner } from '@/shared/ui/layout';
import { AppLayout } from './AppLayout';

function page(loader: () => Promise<{ default: ComponentType }>, perm?: Permission): ReactNode {
  const C = lazy(loader);
  const el = (
    <Suspense fallback={<Spinner />}>
      <C />
    </Suspense>
  );
  return perm ? <RequirePerm perm={perm}>{el}</RequirePerm> : el;
}

/**
 * Rutas con carga diferida por pantalla. Hash router: funciona igual dentro
 * del WebView de Capacitor y en el navegador sin configurar el servidor.
 */
export function createRouter() {
  return createHashRouter([
    {
      element: <AppLayout />,
      children: [
        { index: true, element: page(() => import('@/features/dashboard/DashboardPage')) },
        {
          path: 'nueva',
          element: page(() => import('@/features/atenciones/pages/NuevaAtencionPage'), 'atenciones.crear'),
        },
        {
          path: 'atenciones',
          element: page(() => import('@/features/atenciones/pages/AtencionesPage'), 'atenciones.ver'),
        },
        {
          path: 'atenciones/:id',
          element: page(() => import('@/features/atenciones/pages/EditarAtencionPage'), 'atenciones.editar'),
        },
        {
          path: 'pendientes',
          element: page(() => import('@/features/pendientes/PendientesPage'), 'pendientes.ver'),
        },
        {
          path: 'reportes',
          element: page(() => import('@/features/reportes/pages/ReportesPage'), 'reportes.ver'),
        },
        {
          path: 'reportes/constructor',
          element: page(() => import('@/features/reportes/builder/BuilderPage'), 'reportes.constructor'),
        },
        {
          path: 'reportes/:id',
          element: page(() => import('@/features/reportes/pages/ReportePage'), 'reportes.ver'),
        },
        {
          path: 'importar',
          element: page(() => import('@/features/importacion/ImportarPage'), 'importacion.ejecutar'),
        },
        { path: 'mas', element: page(() => import('./MasPage')) },
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    },
  ]);
}
