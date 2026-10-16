import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { DatabaseAdapter, Row, RunResult, SqlExecutor, SqlParams } from './adapter';
import { dumpDatabase, restoreDump } from './copy';
import { Mutex } from './mutex';
import { SqlJsAdapter } from './sqljs-adapter';

const DB_NAME = 'clinica_tamiz';

/** Contraseña aleatoria de SQLCipher; el plugin la guarda en Keystore/Keychain. */
function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Adaptador nativo (Android/iOS) sobre @capacitor-community/sqlite con la
 * base cifrada con SQLCipher (§10). El volcado y la restauración pasan por
 * una imagen SQLite estándar para que los respaldos sirvan en otro teléfono.
 */
export class CapacitorAdapter implements DatabaseAdapter {
  private readonly mutex = new Mutex();

  private constructor(
    private readonly sqlite: SQLiteConnection,
    private conn: SQLiteDBConnection,
  ) {}

  static async open(): Promise<CapacitorAdapter> {
    const sqlite = new SQLiteConnection(CapacitorSQLite);
    const encryption = (await sqlite.isInConfigEncryption()).result === true;
    if (encryption && !(await sqlite.isSecretStored()).result) {
      await sqlite.setEncryptionSecret(randomSecret());
    }
    // Primera vez: 'secret' crea la base ya cifrada; si existía sin cifrar, 'encryption' la cifra.
    const exists = (await sqlite.isDatabase(DB_NAME)).result;
    const encrypted = exists ? (await sqlite.isDatabaseEncrypted(DB_NAME)).result : false;
    const mode = !encryption ? 'no-encryption' : exists && !encrypted ? 'encryption' : 'secret';
    await sqlite.checkConnectionsConsistency();
    const conn = (await sqlite.isConnection(DB_NAME, false)).result
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, encryption, mode, 1, false);
    await conn.open();
    await conn.execute('PRAGMA foreign_keys = ON;', false);
    return new CapacitorAdapter(sqlite, conn);
  }

  /** Ejecutor directo (ya serializado por el mutex). */
  private readonly direct: SqlExecutor = {
    all: async <T>(sql: string, params: SqlParams = []) =>
      ((await this.conn.query(sql, [...params])).values ?? []) as T[],
    get: async <T>(sql: string, params: SqlParams = []) =>
      ((await this.conn.query(sql, [...params])).values ?? [])[0] as T | undefined,
    run: async (sql: string, params: SqlParams = []): Promise<RunResult> => {
      const r = await this.conn.run(sql, [...params], false);
      return { changes: r.changes?.changes ?? 0 };
    },
    exec: async (sql: string) => {
      await this.conn.execute(sql, false);
    },
  };

  all<T = Row>(sql: string, params?: SqlParams) {
    return this.mutex.run(() => this.direct.all<T>(sql, params));
  }
  get<T = Row>(sql: string, params?: SqlParams) {
    return this.mutex.run(() => this.direct.get<T>(sql, params));
  }
  run(sql: string, params?: SqlParams) {
    return this.mutex.run(() => this.direct.run(sql, params));
  }
  exec(sql: string) {
    return this.mutex.run(() => this.direct.exec(sql));
  }

  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      await this.conn.beginTransaction();
      try {
        const result = await fn(this.direct);
        await this.conn.commitTransaction();
        return result;
      } catch (err) {
        await this.conn.rollbackTransaction();
        throw err;
      }
    });
  }

  private async scratch(data?: Uint8Array): Promise<SqlJsAdapter> {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    return new SqlJsAdapter(SQL, data);
  }

  async exportBinary(): Promise<Uint8Array> {
    const dump = await this.mutex.run(() => dumpDatabase(this.direct));
    const tmp = await this.scratch();
    await restoreDump(tmp, dump);
    return tmp.exportSync();
  }

  async importBinary(data: Uint8Array): Promise<void> {
    const dump = await dumpDatabase(await this.scratch(data));
    await restoreDump(this, dump);
  }

  async close(): Promise<void> {
    await this.mutex.run(async () => {
      await this.conn.close();
      await this.sqlite.closeConnection(DB_NAME, false);
    });
  }
}
