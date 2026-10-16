import type { ReactNode } from 'react';
import type { Actor } from './actor';
import type { Permission } from './permissions';
import { SessionContext, useCan } from './session-context';

export function SessionProvider({ actor, children }: { actor: Actor; children: ReactNode }) {
  return <SessionContext.Provider value={actor}>{children}</SessionContext.Provider>;
}

/** Muestra `children` solo si el actor tiene el permiso. */
export function Can({
  perm,
  children,
  fallback = null,
}: {
  perm: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return useCan(perm) ? <>{children}</> : <>{fallback}</>;
}

/** Protege una ruta completa. */
export function RequirePerm({ perm, children }: { perm: Permission; children: ReactNode }) {
  return (
    <Can
      perm={perm}
      fallback={
        <div role="alert" className="p-6 text-center text-slate-600">
          No tienes permiso para ver esta sección.
        </div>
      }
    >
      {children}
    </Can>
  );
}
