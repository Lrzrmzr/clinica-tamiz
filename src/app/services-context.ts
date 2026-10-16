import { createContext, useContext } from 'react';
import type { ServiceContext } from '@/core/services/context';

export const ServicesContext = createContext<ServiceContext | null>(null);

/** Base y actor para invocar servicios desde componentes. */
export function useServices(): ServiceContext {
  const ctx = useContext(ServicesContext);
  if (!ctx) throw new Error('useServices debe usarse dentro de <AppProviders>');
  return ctx;
}
