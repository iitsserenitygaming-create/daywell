/* Daywell storage: IndexedDB, kept entirely on this device.
 *
 * Object stores (schema version 1):
 *   days     { id: "YYYY-MM-DD", schema, text, checkedTopics: [topicId], tasks: [{id,title,done}], updatedAt }
 *   ink      { id: "YYYY-MM-DD", schema, strokes: [...], updatedAt }   <- separate from days on purpose,
 *            so editing topics/tasks/text never rewrites (or risks) a day's handwriting.
 *   settings { key, ... }  e.g. { key: "topics", list: [{id,name,archived}] }, { key: "eventKinds", list }
 *   events   (added in DB version 2) { id, title, kind, date, time, repeat, until, skips: [date], notes, updatedAt }
 *
 * Migration rule: never rename or delete fields in place. Add a new DB_VERSION
 * step in onupgradeneeded, and keep normalize functions in app.js tolerant of old records.
 */
const DB = (() => {
  const NAME = 'daywell';
  const DB_VERSION = 2; // v2: adds the "events" store (calendar). Existing stores are untouched.
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('ink')) db.createObjectStore('ink', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('events')) db.createObjectStore('events', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        // If Safari drops the connection (it can after the app sleeps), reopen next time.
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { dbPromise = null; reject(req.error); };
      req.onblocked = () => console.warn('Daywell: database upgrade blocked by another open tab.');
    });
    return dbPromise;
  }

  function runOnce(storeNames, mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let result;
      const req = fn(tx);
      if (req && 'onsuccess' in req) req.onsuccess = () => { result = req.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    }));
  }

  // Retry once with a fresh connection: works around Safari's
  // "Connection to Indexed Database server lost" after backgrounding.
  async function run(storeNames, mode, fn) {
    try {
      return await runOnce(storeNames, mode, fn);
    } catch (err) {
      dbPromise = null;
      return runOnce(storeNames, mode, fn);
    }
  }

  return {
    get: (store, key) => run(store, 'readonly', tx => tx.objectStore(store).get(key)),
    put: (store, value) => run(store, 'readwrite', tx => tx.objectStore(store).put(value)),
    remove: (store, key) => run(store, 'readwrite', tx => tx.objectStore(store).delete(key)),
    all: (store) => run(store, 'readonly', tx => tx.objectStore(store).getAll()),
    keys: (store) => run(store, 'readonly', tx => tx.objectStore(store).getAllKeys()),
    // Write many records across stores in ONE transaction (used by import).
    putMany: (entries) => {
      const stores = [...new Set(entries.map(e => e.store))];
      if (!stores.length) return Promise.resolve();
      return run(stores, 'readwrite', tx => {
        for (const e of entries) tx.objectStore(e.store).put(e.value);
        return null;
      });
    },
  };
})();
