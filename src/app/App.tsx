import { useEffect, useMemo, useState } from 'react';
import { RouterProvider } from 'react-router-dom';
import { errorMessage } from '@/core/errors/app-error';
import { AppLock } from '@/core/security/AppLock';
import { Bienvenida } from '@/features/admin/Bienvenida';
import { AppProviders } from './AppProviders';
import { bootstrap, type AppRuntime } from './bootstrap';
import { createRouter } from './routes';

type State =
  { status: 'loading' } | { status: 'ready'; runtime: AppRuntime } | { status: 'error'; message: string };

export function App({ init = bootstrap }: { init?: () => Promise<AppRuntime> }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    init()
      .then((runtime) => !cancelled && setState({ status: 'ready', runtime }))
      .catch((err: unknown) => {
        console.error(err);
        if (!cancelled) setState({ status: 'error', message: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [init]);

  if (state.status === 'loading') {
    return (
      <div role="status" className="flex h-full flex-col items-center justify-center gap-3 text-slate-500">
        <span className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
        Preparando la base de datos…
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div role="alert" className="mx-auto max-w-md p-6 text-center">
        <h1 className="mb-2 text-lg font-semibold text-red-700">No se pudo iniciar la aplicación</h1>
        <p className="text-sm text-slate-600">{state.message}</p>
      </div>
    );
  }
  return <AppRoot runtime={state.runtime} />;
}

export function AppRoot({ runtime }: { runtime: AppRuntime }) {
  const router = useMemo(() => createRouter(), []);
  return (
    <AppProviders runtime={runtime}>
      <AppLock>
        <Bienvenida>
          <RouterProvider router={router} />
        </Bienvenida>
      </AppLock>
    </AppProviders>
  );
}
