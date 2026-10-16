import initSqlJs from 'sql.js';
import { SqlJsAdapter } from './sqljs-adapter';

/** Crea una base en memoria (Node: pruebas y scripts). */
export async function createMemoryDb(data?: Uint8Array): Promise<SqlJsAdapter> {
  const SQL = await initSqlJs();
  return new SqlJsAdapter(SQL, data);
}
