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
        {
          path: 'admin',
          element: page(() => import('@/features/admin/AdminPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/catalogos',
          element: page(() => import('@/features/admin/CatalogosSistemaPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/paquetes',
          element: page(() => import('@/features/admin/PaquetesPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/estudios',
          element: page(() => import('@/features/admin/EstudiosPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/medios',
          element: page(() => import('@/features/admin/MediosPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/pediatras',
          element: page(() => import('@/features/admin/PediatrasAdminPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/texto-libre',
          element: page(() => import('@/features/admin/TextoLibrePage'), 'catalogos.ver'),
        },
        {
          path: 'admin/alias',
          element: page(() => import('@/features/admin/AliasPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/parametros',
          element: page(() => import('@/features/admin/ParametrosPage'), 'parametros.editar'),
        },
        {
          path: 'admin/formato',
          element: page(() => import('@/features/admin/FormatoPage'), 'parametros.editar'),
        },
        {
          path: 'admin/perfil',
          element: page(() => import('@/features/admin/PerfilPage'), 'catalogos.ver'),
        },
        {
          path: 'admin/datos',
          element: page(() => import('@/features/admin/DatosPage'), 'respaldos.crear'),
        },
        {
          path: 'admin/seguridad',
          element: page(() => import('@/features/admin/SeguridadPage'), 'parametros.editar'),
        },
        {
          path: 'admin/bitacora',
          element: page(() => import('@/features/admin/BitacoraPage'), 'bitacora.ver'),
        },
        { path: 'mas', element: page(() => import('./MasPage')) },
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    },
  ]);
}
