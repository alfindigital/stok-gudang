// Penyimpanan di atas IndexedDB. Versi tiruan untuk tes ada di tests/memdb.js.
// db.tx(mode, fn) menjalankan fn di satu transaksi: semua jadi, atau tidak sama sekali.
import { STORES } from './skema.js';

const SEMUA = [...STORES, 'kv'];
const minta = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });

export function openDb(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      for (const s of SEMUA) req.result.createObjectStore(s, { keyPath: s === 'kv' ? 'k' : 'id' });
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Penyimpanan sedang dipakai tab lain.'));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(wrap(db));
    };
  });
}

export const deleteDb = (name) => new Promise((ok) => {
  const req = indexedDB.deleteDatabase(name);
  req.onsuccess = req.onerror = req.onblocked = () => ok();
});

function wrap(db) {
  return {
    close: () => db.close(),
    async tx(mode, fn) {
      const t = db.transaction(SEMUA, mode, mode === 'readwrite' ? { durability: 'strict' } : {});
      const done = new Promise((ok, no) => {
        t.oncomplete = () => ok();
        t.onabort = () => no(t.error || new Error('Transaksi dibatalkan.'));
      });
      done.catch(() => {});
      const os = (s) => t.objectStore(s);
      const api = {
        get: (s, key) => minta(os(s).get(key)),
        add: (s, v) => minta(os(s).add(v)),
        put: (s, v) => minta(os(s).put(v)),
        del: (s, key) => minta(os(s).delete(key)),
        clear: (s) => minta(os(s).clear()),
        all: (s) => minta(os(s).getAll()),
      };
      let out;
      try {
        out = await fn(api);
      } catch (err) {
        try { t.abort(); } catch { /* sudah selesai */ }
        await done.catch(() => {});
        throw err;
      }
      await done; // "tersimpan" baru boleh dikatakan sesudah transaksi selesai
      return out;
    },
  };
}
