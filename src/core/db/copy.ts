import type { DatabaseAdapter, Row, SqlExecutor } from './adapter';

/**
 * Volcado y restauración genéricos sobre cualquier adaptador. Permiten
 * respaldar una base nativa cifrada (SQLCipher, cuya clave vive en el
 * dispositivo) como una imagen SQLite estándar que se puede restaurar en
 * otro teléfono.
 */
export interface DatabaseDump {
  /** CREATE TABLE en orden de creación. */
  tables: { name: string; sql: string; rows: Row[] }[];
  /** CREATE INDEX / CREATE TRIGGER. */
  extras: string[];
}

export async function dumpDatabase(db: SqlExecutor): Promise<DatabaseDump> {
  const objects = await db.all<{ type: string; name: string; sql: string | null }>(
    `SELECT type, name, sql FROM sqlite_master
      WHERE name NOT LIKE 'sqlite_%' AND sql IS NOT NULL
      ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, rowid`,
  );
  const tables: DatabaseDump['tables'] = [];
  for (const o of objects.filter((x) => x.type === 'table')) {
    tables.push({ name: o.name, sql: o.sql!, rows: await db.all(`SELECT * FROM "${o.name}"`) });
  }
  return { tables, extras: objects.filter((x) => x.type !== 'table').map((x) => x.sql!) };
}

/**
 * Reemplaza todo el contenido de `db` por el volcado, en una transacción.
 * Las llaves foráneas se desactivan durante la carga y se verifican al final.
 */
export async function restoreDump(db: DatabaseAdapter, dump: DatabaseDump): Promise<void> {
  await db.exec('PRAGMA foreign_keys = OFF');
  try {
    await db.transaction(async (tx) => {
      const existing = await tx.all<{ type: string; name: string }>(
        "SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','trigger','view')",
      );
      for (const o of existing.filter((x) => x.type !== 'table'))
        await tx.exec(`DROP ${o.type.toUpperCase()} IF EXISTS "${o.name}"`);
      for (const o of existing.filter((x) => x.type === 'table'))
        await tx.exec(`DROP TABLE IF EXISTS "${o.name}"`);
      for (const t of dump.tables) {
        await tx.exec(t.sql);
        for (const r of t.rows) {
          const cols = Object.keys(r);
          await tx.run(
            `INSERT INTO "${t.name}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
            Object.values(r),
          );
        }
      }
      for (const sql of dump.extras) await tx.exec(sql);
      const broken = await tx.all('PRAGMA foreign_key_check');
      if (broken.length) throw new Error(`La copia tiene ${broken.length} referencias inválidas`);
    });
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}
