import type { Actor } from './actor';
import type { UsuariosRepository } from './usuarios.repository';

/**
 * Proveedor de identidad. Activar login o perfiles en el futuro es cambiar
 * de implementación, sin tocar pantallas ni servicios (§9.8).
 */
export interface AuthProvider {
  /** Resuelve el usuario actual al iniciar la app. */
  init(): Promise<Actor>;
  signIn?(credenciales: unknown): Promise<Actor>;
  signOut?(): Promise<void>;
}

/** v1: un único administrador local, sin login. */
export class LocalSingleUserProvider implements AuthProvider {
  constructor(private readonly usuarios: UsuariosRepository) {}

  async init(): Promise<Actor> {
    const admin = await this.usuarios.getSystemAdmin();
    const [permisos, deviceId] = await Promise.all([
      this.usuarios.permisosDe(admin.id),
      this.usuarios.deviceId(),
    ]);
    return { id: admin.id, nombre: admin.nombre, deviceId, permisos: new Set(permisos) };
  }
}
