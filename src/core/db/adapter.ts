/**
 * Contrato de acceso a datos. Toda la app habla con SQLite a través de esta
 * interfaz; las implementaciones concretas (sql.js para web/tests, Capacitor
 * SQLite para Android/iOS) quedan aisladas en sus propios módulos.
 */
export type SqlValue = string | number | null | Uint8Array;
export type SqlParams = readonly SqlValue[];
export type Row = Record<string, SqlValue>;

export interface RunResult {
  changes: number;
}

export interface SqlExecutor {
  /** Devuelve todas las filas de una consulta. */
  all<T = Row>(sql: string, params?: SqlParams): Promise<T[]>;
  /** Devuelve la primera fila o `undefined`. */
  get<T = Row>(sql: string, params?: SqlParams): Promise<T | undefined>;
  /** Ejecuta una sentencia de escritura parametrizada. */
  run(sql: string, params?: SqlParams): Promise<RunResult>;
  /** Ejecuta un script con varias sentencias (sin parámetros). Solo para migraciones. */
  exec(sql: string): Promise<void>;
}

export interface DatabaseAdapter extends SqlExecutor {
  /**
   * Ejecuta `fn` dentro de una transacción. Si `fn` lanza, se hace ROLLBACK.
   * Las operaciones deben hacerse con el `tx` recibido, nunca con el adaptador.
   */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  /** Imagen binaria completa de la base (para respaldos). */
  exportBinary(): Promise<Uint8Array>;
  /** Reemplaza la base completa por una imagen binaria (restauración). */
  importBinary(data: Uint8Array): Promise<void>;
  /** Termina de guardar lo pendiente (la base web persiste en IndexedDB con retraso). */
  flush?(): Promise<void>;
  close(): Promise<void>;
}

/** Ejecutor que acepta tanto el adaptador como una transacción. */
export type Db = SqlExecutor;
