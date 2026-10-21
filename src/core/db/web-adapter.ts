import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { SqlJsAdapter } from './sqljs-adapter';

const IDB_NAME = 'clinica-tamiz';
const IDB_STORE = 'sqlite';
const IDB_KEY = 'main';
const SAVE_DEBOUNCE_MS = 250;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(): Promise<Uint8Array | undefined> {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const req = idb.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => resolve(req.result as Uint8Array | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(data: Uint8Array): Promise<void> {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(data, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Base para navegador (desarrollo y uso de escritorio vía web): SQLite en WASM
 * persistido en IndexedDB del propio navegador. Nada sale del dispositivo.
 */
export async function createWebDatabase(): Promise<SqlJsAdapter> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const data = await idbGet();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;

  const flush = (adapter: SqlJsAdapter) => {
    if (!pending) return;
    pending = false;
    idbPut(adapter.exportSync()).catch((e) => console.error('No se pudo guardar la base', e));
  };

  const adapter = new SqlJsAdapter(SQL, data, {
    onCommit: (a) => {
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(() => flush(a), SAVE_DEBOUNCE_MS);
    },
  });

  // Guardado inmediato si la pestaña se oculta o se cierra.
  const flushNow = () => {
    clearTimeout(timer);
    flush(adapter);
  };
  addEventListener('pagehide', flushNow);
  // Antes de recargar la app (p. ej. tras restaurar) hay que esperar a que IndexedDB confirme.
  adapter.flush = async () => {
    clearTimeout(timer);
    pending = false;
    await idbPut(adapter.exportSync());
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow();
  });

  return adapter;
}
