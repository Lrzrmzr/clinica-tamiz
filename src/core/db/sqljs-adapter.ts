import type { Database, SqlJsStatic } from 'sql.js';
import type { DatabaseAdapter, Row, RunResult, SqlExecutor, SqlParams } from './adapter';
import { Mutex } from './mutex';

export interface SqlJsAdapterOptions {
  /** Se invoca tras cada escritura confirmada (para persistir en IndexedDB, por ejemplo). */
  onCommit?: (adapter: SqlJsAdapter) => void;
}

/**
 * Adaptador sobre sql.js (SQLite compilado a WASM). Se usa en el navegador
 * durante el desarrollo y en las pruebas: es el mismo motor SQLite que en el
 * dispositivo, sin binarios nativos.
 */
export class SqlJsAdapter implements DatabaseAdapter {
  private readonly mutex = new Mutex();
  private db: Database;
  flush?: () => Promise<void>;

  constructor(
    private readonly SQL: SqlJsStatic,
    data?: Uint8Array,
    private readonly options: SqlJsAdapterOptions = {},
  ) {
    this.db = this.open(data);
  }

  private open(data?: Uint8Array): Database {
    const db = new this.SQL.Database(data);
    db.run('PRAGMA foreign_keys = ON');
    return db;
  }

  /** Ejecutor sin candado: solo se entrega dentro de una transacción ya serializada. */
  private readonly direct: SqlExecutor = {
    all: async <T>(sql: string, params: SqlParams = []) => this.allSync<T>(sql, params),
    get: async <T>(sql: string, params: SqlParams = []) => this.allSync<T>(sql, params)[0],
    run: async (sql: string, params: SqlParams = []) => this.runSync(sql, params),
    exec: async (sql: string) => {
      this.db.exec(sql);
    },
  };

  private allSync<T>(sql: string, params: SqlParams): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params as never);
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      return rows;
    } finally {
      stmt.free();
    }
  }

  private runSync(sql: string, params: SqlParams): RunResult {
    this.db.run(sql, params as never);
    return { changes: this.db.getRowsModified() };
  }

  private notify(): void {
    this.options.onCommit?.(this);
  }

  all<T = Row>(sql: string, params?: SqlParams): Promise<T[]> {
    return this.mutex.run(() => this.direct.all<T>(sql, params));
  }

  get<T = Row>(sql: string, params?: SqlParams): Promise<T | undefined> {
    return this.mutex.run(() => this.direct.get<T>(sql, params));
  }

  run(sql: string, params?: SqlParams): Promise<RunResult> {
    return this.mutex.run(async () => {
      const r = await this.direct.run(sql, params);
      this.notify();
      return r;
    });
  }

  exec(sql: string): Promise<void> {
    return this.mutex.run(async () => {
      await this.direct.exec(sql);
      this.notify();
    });
  }

  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      this.db.run('BEGIN');
      try {
        const result = await fn(this.direct);
        this.db.run('COMMIT');
        this.notify();
        return result;
      } catch (err) {
        this.db.run('ROLLBACK');
        throw err;
      }
    });
  }

  exportBinary(): Promise<Uint8Array> {
    return this.mutex.run(async () => this.db.export());
  }

  /** Exportación síncrona para persistencia; solo debe llamarse fuera de una transacción. */
  exportSync(): Uint8Array {
    return this.db.export();
  }

  importBinary(data: Uint8Array): Promise<void> {
    return this.mutex.run(async () => {
      const next = this.open(data);
      this.db.close();
      this.db = next;
      this.notify();
    });
  }

  close(): Promise<void> {
    return this.mutex.run(async () => this.db.close());
  }
}
