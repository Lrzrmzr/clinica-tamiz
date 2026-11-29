import type { DatabaseAdapter } from './adapter';
import { MIGRATIONS } from './migrations';
import { migrate } from './migrator';
import { seedDatabase, type SeedResult } from './seed/seed';
import type { SeedFile } from './seed/seed-types';

/** Deja la base lista para usarse: migraciones pendientes + seed del primer arranque. */
export async function prepareDatabase(db: DatabaseAdapter, seed?: SeedFile): Promise<SeedResult> {
  await migrate(db, MIGRATIONS);
  return seedDatabase(db, seed);
}
