import { createContext, useContext } from 'react';
import type { Actor } from './actor';
import type { Permission } from './permissions';

export const SessionContext = createContext<Actor | null>(null);

export function useActor(): Actor {
  const actor = useContext(SessionContext);
  if (!actor) throw new Error('useActor debe usarse dentro de <SessionProvider>');
  return actor;
}

export function useCan(permission: Permission): boolean {
  return useActor().permisos.has(permission);
}
