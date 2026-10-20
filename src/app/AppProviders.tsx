import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { SessionProvider } from '@/core/auth/session';
import { RenameActorContext } from '@/core/auth/session-context';
import { ToastProvider } from '@/shared/ui/Toast';
import type { AppRuntime } from './bootstrap';
import { ServicesContext } from './services-context';

export function AppProviders({ runtime, children }: { runtime: AppRuntime; children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Todo es local: no hay red que reintentar ni datos "viejos" de otro origen.
          queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false },
          mutations: { retry: false },
        },
      }),
  );
  // El nombre del actor puede cambiar en la sesión (bienvenida, Perfil) sin reiniciar la app.
  const [actor, setActor] = useState(runtime.actor);
  const services = useMemo(() => ({ ...runtime, actor }), [runtime, actor]);
  const rename = useMemo(() => (nombre: string) => setActor((a) => ({ ...a, nombre })), []);
  return (
    <QueryClientProvider client={queryClient}>
      <ServicesContext.Provider value={services}>
        <SessionProvider actor={actor}>
          <RenameActorContext.Provider value={rename}>
            <ToastProvider>{children}</ToastProvider>
          </RenameActorContext.Provider>
        </SessionProvider>
      </ServicesContext.Provider>
    </QueryClientProvider>
  );
}
