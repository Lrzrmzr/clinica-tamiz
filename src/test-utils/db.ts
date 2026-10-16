import { prepareDatabase } from '@/core/db/setup';
import { createMemoryDb } from '@/core/db/sqljs-node';
import type { SqlJsAdapter } from '@/core/db/sqljs-adapter';

export interface TestDb {
  db: SqlJsAdapter;
  adminId: string;
  deviceId: string;
}

/** Base en memoria migrada y con seed, lista para pruebas de integración. */
export async function createTestDb(): Promise<TestDb> {
  const db = await createMemoryDb();
  const { adminId, deviceId } = await prepareDatabase(db);
  return { db, adminId, deviceId };
}

/** Id de un ítem de catálogo de sistema por código. */
export async function itemId(db: SqlJsAdapter, catalogo: string, code: string): Promise<string> {
  const row = await db.get<{ id: string }>('SELECT id FROM catalogo_items WHERE catalogo = ? AND code = ?', [
    catalogo,
    code,
  ]);
  if (!row) throw new Error(`No existe ${catalogo}.${code}`);
  return row.id;
}

/** Id por código en una tabla de catálogo de operación (paquetes, estudios, medios_referencia). */
export async function codeId(
  db: SqlJsAdapter,
  table: 'paquetes' | 'estudios' | 'medios_referencia',
  code: string,
): Promise<string> {
  const row = await db.get<{ id: string }>(`SELECT id FROM ${table} WHERE code = ?`, [code]);
  if (!row) throw new Error(`No existe ${table}.${code}`);
  return row.id;
}
