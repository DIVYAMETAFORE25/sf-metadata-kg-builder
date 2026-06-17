/**
 * Tiny dependency-free IndexedDB key–value store.
 *
 * Used to persist the parsed org (and recent sessions) so a page refresh doesn't
 * wipe the work. IndexedDB (not localStorage) because parsed metadata can be
 * large — well past localStorage's ~5 MB limit. All calls fail soft: if
 * IndexedDB is unavailable (private mode, SSR, headless), they no-op.
 */

const DB_NAME = "metafore";
const STORE = "kv";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest
): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (!db) {
          resolve(undefined);
          return;
        }
        try {
          const tx = db.transaction(STORE, mode);
          const req = op(tx.objectStore(STORE));
          req.onsuccess = () => resolve(req.result as T);
          req.onerror = () => resolve(undefined);
        } catch {
          resolve(undefined);
        }
      })
  );
}

export function idbGet<T>(key: string): Promise<T | undefined> {
  return run<T>("readonly", (s) => s.get(key));
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  await run("readwrite", (s) => s.put(value, key));
}

export async function idbDel(key: string): Promise<void> {
  await run("readwrite", (s) => s.delete(key));
}

/** Wipe the entire key–value store (all saved sessions + pointers). */
export async function idbClear(): Promise<void> {
  await run("readwrite", (s) => s.clear());
}
