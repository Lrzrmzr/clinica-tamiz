import type { Actor } from '@/core/auth/actor';
import { LocalSingleUserProvider, type AuthProvider } from '@/core/auth/auth-provider';
import { UsuariosRepository } from '@/core/auth/usuarios.repository';
import type { DatabaseAdapter } from '@/core/db/adapter';
import { prepareDatabase } from '@/core/db/setup';

export interface AppRuntime {
  db: DatabaseAdapter;
  actor: Actor;
}

/** Elige el adaptador según la plataforma (nativo con Capacitor o navegador). */
async function openDatabase(): Promise<DatabaseAdapter> {
  const { Capacitor } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform()) {
    const [{ CapacitorAdapter }, { registerNativePlatform }] = await Promise.all([
      import('@/core/db/capacitor-adapter'),
      import('@/core/platform/native'),
    ]);
    registerNativePlatform();
    return CapacitorAdapter.open();
  }
  const { createWebDatabase } = await import('@/core/db/web-adapter');
  return createWebDatabase();
}

/**
 * Arranque: abre la BD, aplica migraciones, carga el seed en el primer uso y
 * resuelve el actor con el proveedor de identidad configurado.
 */
export async function bootstrap(
  open: () => Promise<DatabaseAdapter> = openDatabase,
  provider: (db: DatabaseAdapter) => AuthProvider = (db) =>
    new LocalSingleUserProvider(new UsuariosRepository(db)),
): Promise<AppRuntime> {
  const db = await open();
  await prepareDatabase(db);
  const actor = await provider(db).init();
  return { db, actor };
}
