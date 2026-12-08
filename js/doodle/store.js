'use strict';

/* ---------- 涂鸦板作品存储：IndexedDB，上限 20 幅，超出删最旧 ---------- */
const DoodleStore = {
  MAX_WORKS: 20,
  _db: null,

  _open() {
    if (this._db) return Promise.resolve(this._db);
    if (!window.indexedDB) return Promise.reject(new Error('idb-unavailable'));
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('kl-doodle', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('works', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => { this._db = req.result; resolve(this._db); };
      req.onerror = () => reject(req.error || new Error('idb-unavailable'));
      req.onblocked = () => reject(new Error('idb-blocked'));
    });
  },

  _store(mode) {
    return this._open().then(db => db.transaction('works', mode).objectStore('works'));
  },

  /* 写入作品，返回 id；随后执行上限淘汰 */
  add(blob, w, h) {
    return this._store('readwrite')
      .then(store => new Promise((resolve, reject) => {
        const req = store.add({ ts: Date.now(), blob, w, h });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }))
      .then(id => this._evict().then(() => id));
  },

  /* 超出 MAX_WORKS 时按 (ts asc, id asc) 删除最旧 */
  _evict() {
    return this._store('readwrite').then(store => new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result;
        if (all.length <= this.MAX_WORKS) return resolve();
        all.sort((a, b) => a.ts - b.ts || a.id - b.id);
        const doomed = all.slice(0, all.length - this.MAX_WORKS);
        let chain = Promise.resolve();
        for (const r of doomed) {
          chain = chain.then(() => new Promise((res2, rej2) => {
            const d = store.delete(r.id);
            d.onsuccess = () => res2();
            d.onerror = () => rej2(d.error);
          }));
        }
        chain.then(resolve, reject);
      };
      req.onerror = () => reject(req.error);
    }));
  },

  /* 全部作品，按 (ts desc, id desc)：新作品在前 */
  list() {
    return this._store('readonly').then(store => new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result;
        all.sort((a, b) => b.ts - a.ts || b.id - a.id);
        resolve(all);
      };
      req.onerror = () => reject(req.error);
    }));
  },

  remove(id) {
    return this._store('readwrite').then(store => new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    }));
  },

  count() {
    return this._store('readonly').then(store => new Promise((resolve, reject) => {
      const req = store.count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  },
};