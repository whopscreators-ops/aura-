// IndexedDB: track metadata, audio blobs (offline library), key/value cache
const NAME = 'aura-player', VER = 1;
let dbp;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('tracks', { keyPath: 'id' });
      d.createObjectStore('blobs');
      d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function run(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const dbGet = (s, k) => run(s, 'readonly', o => o.get(k));
export const dbAll = s => run(s, 'readonly', o => o.getAll());
export const dbPut = (s, v, k) => run(s, 'readwrite', o => (k === undefined ? o.put(v) : o.put(v, k)));
export const dbDel = (s, k) => run(s, 'readwrite', o => o.delete(k));
export const dbClear = s => run(s, 'readwrite', o => o.clear());

export const listTracks = async () => (await dbAll('tracks')).sort((a, b) => b.addedAt - a.addedAt);
export const getBlob = id => dbGet('blobs', id);
export async function saveTrack(meta, blob) {
  await dbPut('blobs', blob, meta.id);
  await dbPut('tracks', meta);
}
export async function removeTrack(id) { await dbDel('blobs', id); await dbDel('tracks', id); }
export const updateTrack = async (id, patch) => {
  const t = await dbGet('tracks', id);
  if (t) await dbPut('tracks', { ...t, ...patch });
};
export const kvGet = k => dbGet('kv', k);
export const kvSet = (k, v) => dbPut('kv', v, k);

export async function storageInfo() {
  try {
    const e = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return { usage: e.usage || 0, quota: e.quota || 0, persisted };
  } catch { return { usage: 0, quota: 0, persisted: false }; }
}
export const persistStorage = () => navigator.storage?.persist?.().catch(() => false);
