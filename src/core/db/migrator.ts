import type { DatabaseAdapter } from './adapter';
import type { Migration } from './migrations/types';

export interface MigrationResult {
  applied: number[];
  current: number;
}

/**
 * Aplica en orden las migraciones pendientes, cada una en su propia
 * transacción. Falla si las versiones no son únicas.
 */
export async function migrate(
  db: DatabaseAdapter,
  migrations: readonly Migration[],
): Promise<MigrationResult> {
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  sorted.forEach((m, i) => {
    if (i > 0 && m.version === sorted[i - 1]!.version) {
      throw new Error(`Versión de migración duplicada: ${m.version}`);
    }
  });

  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);

  const row = await db.get<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations');
  let current = row?.v ?? 0;
  const applied: number[] = [];

  for (const m of sorted) {
    if (m.version <= current) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.up);
      await tx.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [
        m.version,
        m.name,
        new Date().toISOString(),
      ]);
    });
    applied.push(m.version);
    current = m.version;
  }
  return { applied, current };
}
