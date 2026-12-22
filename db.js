// Local database on the phone (IndexedDB). Data stays in this browser.
// Use "Backup" in the app to export a file you can keep safe.

const DB_NAME = 'cctv-quote-app';
const DB_VERSION = 1;
const STORES = ['products', 'customers', 'quotations', 'settings'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      STORES.forEach((name) => {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const os = tx.objectStore(store);
    const req = fn(os);
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const db = {
  getAll: (store) => run(store, 'readonly', (os) => os.getAll()),
  get: (store, id) => run(store, 'readonly', (os) => os.get(id)),
  put: (store, value) => run(store, 'readwrite', (os) => os.put(value)),
  remove: (store, id) => run(store, 'readwrite', (os) => os.delete(id)),
  clear: (store) => run(store, 'readwrite', (os) => os.clear()),
  async putMany(store, values) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      values.forEach((v) => os.put(v));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  },
};

export function newId(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
