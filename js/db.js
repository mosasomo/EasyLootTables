'use strict';
/* Thin IndexedDB wrapper.
   Stores: projects {id,name,updatedAt,json,counts}, backups {id(auto),projectId,kind,label,createdAt,json,counts},
           images {id,data} (content-addressed, shared by all projects), handles {projectId,handle} (linked project files). */

const DB_NAME = 'easy-loot-tables';
let _db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB is not available')); return; }
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('projects', { keyPath: 'id' });
      const b = db.createObjectStore('backups', { keyPath: 'id', autoIncrement: true });
      b.createIndex('projectId', 'projectId');
      db.createObjectStore('images', { keyPath: 'id' });
      db.createObjectStore('handles', { keyPath: 'projectId' });
    };
    r.onsuccess = () => { _db = r.result; resolve(_db); };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Storage is blocked by another open tab of this app.'));
  });
}

function _req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function _tx(store, mode, fn) {
  return new Promise((res, rej) => {
    const t = _db.transaction(store, mode);
    let out;
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Transaction aborted'));
    Promise.resolve(fn(t.objectStore(store))).then(v => { out = v; });
  });
}

const DB = {
  get ok() { return !!_db; },
  get: (s, k) => _db ? _req(_db.transaction(s).objectStore(s).get(k)) : Promise.resolve(undefined),
  all: s => _db ? _req(_db.transaction(s).objectStore(s).getAll()) : Promise.resolve([]),
  keys: s => _db ? _req(_db.transaction(s).objectStore(s).getAllKeys()) : Promise.resolve([]),
  put: (s, v) => _db ? _tx(s, 'readwrite', st => _req(st.put(v))) : Promise.resolve(),
  del: (s, k) => _db ? _tx(s, 'readwrite', st => _req(st.delete(k))) : Promise.resolve(),
  byIndex: (s, idx, v) => _db ? _req(_db.transaction(s).objectStore(s).index(idx).getAll(v)) : Promise.resolve([]),
};
