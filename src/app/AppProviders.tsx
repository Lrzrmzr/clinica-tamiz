import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { SessionProvider } from '@/core/auth/session';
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
  return (
    <QueryClientProvider client={queryClient}>
      <ServicesContext.Provider value={runtime}>
        <SessionProvider actor={runtime.actor}>
          <ToastProvider>{children}</ToastProvider>
        </SessionProvider>
      </ServicesContext.Provider>
    </QueryClientProvider>
  );
}
