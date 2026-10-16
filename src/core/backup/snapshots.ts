/**
 * Respaldos automáticos locales antes de cambios masivos (§9.7): importar,
 * fusionar, importar configuración, restaurar. Se guardan en el propio
 * dispositivo (sin contraseña, en el almacenamiento privado de la app) y se
 * conservan los últimos N.
 */
export interface Snapshot {
  id: string;
  createdAt: string;
  motivo: string;
  size: number;
}

export interface SnapshotStore {
  list(): Promise<Snapshot[]>;
  save(s: Snapshot, data: Uint8Array): Promise<void>;
  load(id: string): Promise<Uint8Array | undefined>;
  remove(id: string): Promise<void>;
}

export const MAX_SNAPSHOTS = 5;

export class MemorySnapshotStore implements SnapshotStore {
  private items = new Map<string, { s: Snapshot; data: Uint8Array }>();
  async list() {
    return [...this.items.values()].map((x) => x.s).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async save(s: Snapshot, data: Uint8Array) {
    this.items.set(s.id, { s, data });
  }
  async load(id: string) {
    return this.items.get(id)?.data;
  }
  async remove(id: string) {
    this.items.delete(id);
  }
}

const IDB = 'clinica-tamiz-snapshots';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(IDB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('meta', { keyPath: 'id' });
      r.result.createObjectStore('data');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function tx<T>(
  stores: string[],
  mode: IDBTransactionMode,
  fn: (t: IDBTransaction) => IDBRequest<T> | void,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(stores, mode);
        const req = fn(t);
        t.oncomplete = () => resolve(req ? (req.result as T) : (undefined as T));
        t.onerror = () => reject(t.error);
      }),
  );
}

/** Implementación para navegador (IndexedDB). En Capacitor se usa el sistema de archivos privado. */
export class IdbSnapshotStore implements SnapshotStore {
  async list() {
    const all = await tx<Snapshot[]>(['meta'], 'readonly', (t) => t.objectStore('meta').getAll());
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async save(s: Snapshot, data: Uint8Array) {
    await tx(['meta', 'data'], 'readwrite', (t) => {
      t.objectStore('meta').put(s);
      t.objectStore('data').put(data, s.id);
    });
  }
  async load(id: string) {
    return tx<Uint8Array | undefined>(['data'], 'readonly', (t) => t.objectStore('data').get(id));
  }
  async remove(id: string) {
    await tx(['meta', 'data'], 'readwrite', (t) => {
      t.objectStore('meta').delete(id);
      t.objectStore('data').delete(id);
    });
  }
}

let store: SnapshotStore =
  typeof indexedDB === 'undefined' ? new MemorySnapshotStore() : new IdbSnapshotStore();

export const snapshots = {
  get: () => store,
  register(s: SnapshotStore) {
    store = s;
  },
};
