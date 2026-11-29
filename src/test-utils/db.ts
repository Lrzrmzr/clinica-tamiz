import { prepareDatabase } from '@/core/db/setup';
import { createMemoryDb } from '@/core/db/sqljs-node';
import type { SqlJsAdapter } from '@/core/db/sqljs-adapter';
import type { SeedFile } from '@/core/db/seed/seed-types';

export interface TestDb {
  db: SqlJsAdapter;
  adminId: string;
  deviceId: string;
}

/** Base en memoria migrada y con seed (el ficticio por defecto), lista para pruebas de integración. */
export async function createTestDb(seed?: SeedFile): Promise<TestDb> {
  const db = await createMemoryDb();
  const { adminId, deviceId } = await prepareDatabase(db, seed);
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

let folioSeq = 9000;

/**
 * Inserta una atención directamente en la BD (sin pasar por el servicio),
 * para pruebas de catálogos y reportes. Por defecto: Paquete 4, Facebook.
 */
export async function insertAtencionRaw(
  t: TestDb,
  overrides: Record<string, string | number | null> = {},
  estudios: Record<string, 'realizado' | 'pendiente' | 'cancelado'> = {},
): Promise<string> {
  const id = crypto.randomUUID();
  const v: Record<string, string | number | null> = {
    id,
    folio: folioSeq++,
    fecha: '2026-10-05',
    genero_id: await itemId(t.db, 'genero', 'M'),
    rango_edad_id: await itemId(t.db, 'rango_edad_paciente', '1_3M'),
    madre_rango_edad_id: await itemId(t.db, 'rango_edad_padres', 'GT30'),
    madre_escolaridad_id: await itemId(t.db, 'escolaridad', 'LIC'),
    padre_rango_edad_id: await itemId(t.db, 'rango_edad_padres', 'GT30'),
    padre_escolaridad_id: await itemId(t.db, 'escolaridad', 'LIC'),
    institucion_id: await itemId(t.db, 'institucion', 'PRIV'),
    paquete_id: await codeId(t.db, 'paquetes', 'PAQ4'),
    medio_referencia_id: await codeId(t.db, 'medios_referencia', 'FB'),
    device_id: t.deviceId,
    created_at: '2026-10-05T12:00:00.000Z',
    created_by: t.adminId,
    updated_at: '2026-10-05T12:00:00.000Z',
    updated_by: t.adminId,
    ...overrides,
  };
  await t.db.run(
    `INSERT INTO atenciones (${Object.keys(v).join(', ')}) VALUES (${Object.keys(v)
      .map(() => '?')
      .join(', ')})`,
    Object.values(v),
  );
  for (const [code, estado] of Object.entries(estudios)) {
    await t.db.run('INSERT INTO atencion_estudios (atencion_id, estudio_id, estado) VALUES (?, ?, ?)', [
      id,
      await codeId(t.db, 'estudios', code),
      estado,
    ]);
  }
  return id;
}
