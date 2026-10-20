import { AppError } from '@/core/errors/app-error';
import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from './permissions';

/** Usuario actual. Siempre existe, aunque hoy sea el administrador local (§9.2). */
export interface Actor {
  id: string;
  nombre: string;
  deviceId: string;
  permisos: ReadonlySet<Permission>;
}

export function can(actor: Actor, permission: Permission): boolean {
  return actor.permisos.has(permission);
}

/** Verificación en servicios: la UI oculta, el servicio vuelve a validar (§9.4). */
export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor, permission)) {
    throw new AppError(
      'FORBIDDEN',
      `No tienes permiso para: ${PERMISSIONS[permission].descripcion.toLowerCase()}`,
    );
  }
}

/** Actor con todos los permisos (pruebas y herramientas). */
/** Nombre con el que se crea el administrador; mientras no cambie se pide el nombre real. */
export const DEFAULT_ADMIN_NAME = 'Administrador';

export function fullActor(id: string, deviceId: string, nombre = DEFAULT_ADMIN_NAME): Actor {
  return { id, nombre, deviceId, permisos: new Set(ALL_PERMISSIONS) };
}
