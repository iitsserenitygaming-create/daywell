/* Daywell storage: IndexedDB, kept entirely on this device.
 *
 * Object stores (schema version 1):
 *   days     { id: "YYYY-MM-DD", schema, text, checkedTopics: [topicId], tasks: [{id,title,done}], updatedAt }
 *   ink      { id: "YYYY-MM-DD", schema, strokes: [...], updatedAt }   <- separate from days on purpose,
 *            so editing topics/tasks/text never rewrites (or risks) a day's handwriting.
 *   settings { key, ... }  e.g. { key: "topics", list: [{id,name,archived}] }, { key: "eventKinds", list }
 *   events   (added in DB version 2) { id, title, kind, date, time, repeat, until, skips: [date], notes, updatedAt }
 *   Added in DB version 3:
 *   boards      { id, year, name, emoji, color, order }                       Goals boards
 *   pins        { id, boardId, title, note, link, status, size, order, image: Blob|null, achievedAt }
 *   routines    { id, name, emoji, kind: "check"|"amount", freq: "daily"|"weekly", target, unit, step, order, archived }
 *   routineLogs { id: "YYYY-MM-DD|routineId", date, routineId, value, target }   (target = snapshot at the time)
 *   wins        { id, title, date, category, note, image: Blob|null }
 *   trackers    { id, name, unit, direction: "down"|"up", start, goal, milestone, show: {...}, entries: [{id,date,value,note}] }
 *   Added in DB version 4 (fields are described in braindump.js and home.js):
 *   notes, moods, checkins, photos
 *   Added in DB version 5 (fields are described in the file of the same section):
 *   meals, recipes, groceries, workouts
 *   Added in DB version 6: vitaminLogs (see intake.js)
 *   Added in DB version 7: visionBooks, visionPages, visionPhotos (see vision.js), realities (see visionreal.js)
 *   Added in DB version 8: books (see books.js)
 *   Added in DB version 9: trips, bucket (see trips.js), stickers, stuck (see stickers.js)
 *   Added in DB version 10: recipeVideos (see recipes.js; not part of backups)
 *   days.tasks[] may also have top: true (one of the day's top three).
 *   events may also have endDate and endTime.
 *
 * Migration rule: never rename or delete fields in place. Add a new DB_VERSION
 * step in onupgradeneeded, and keep normalize functions in app.js tolerant of old records.
 */
const DB = (() => {
  const NAME = 'daywell';
  // v2: adds "events" (calendar). v3: adds goals, routines, wins stores. Existing stores are never touched.
  // v4: adds brain dump, moods, check-ins and banner photos. Same rule: only new stores.
  // v5: adds meals, recipes, groceries, workouts.
  // v6: adds vitaminLogs.
  // v7: adds the Vision Book stores.
  // v8: adds books.
  // v9: adds trips, bucket, stickers and stuck.
  // v10: adds recipeVideos.
  const DB_VERSION = 10;
  const V3_STORES = ['boards', 'pins', 'routines', 'routineLogs', 'wins', 'trackers'];
  const V4_STORES = ['notes', 'moods', 'checkins', 'photos'];
  const V5_STORES = ['meals', 'recipes', 'groceries', 'workouts'];
  const V6_STORES = ['vitaminLogs'];
  const V7_STORES = ['visionBooks', 'visionPages', 'visionPhotos', 'realities'];
  const V8_STORES = ['books'];
  const V9_STORES = ['trips', 'bucket', 'stickers', 'stuck'];
  const V10_STORES = ['recipeVideos'];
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
        for (const name of [...V3_STORES, ...V4_STORES, ...V5_STORES, ...V6_STORES, ...V7_STORES, ...V8_STORES, ...V9_STORES, ...V10_STORES]) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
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

  // One-time copy of everything as it was before the v11 redesign, in a separate database
  // that the app never edits. It can be saved as a backup file from Backup & storage.
  const OLD_STORES = ['days', 'ink', 'settings', 'events', ...V3_STORES];
  function safetyDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('daywell-safety', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('copies', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function safetyRead() {
    const db = await safetyDb();
    try {
      return await new Promise((resolve, reject) => {
        const r = db.transaction('copies').objectStore('copies').get('before-v11');
        r.onsuccess = () => resolve(r.result || null); r.onerror = () => reject(r.error);
      });
    } finally { db.close(); }
  }
  async function safetyCopy() {
    if (await safetyRead()) return;
    const stores = {};
    // One transaction, so the copy is a single consistent moment.
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(OLD_STORES);
      for (const s of OLD_STORES) { const r = tx.objectStore(s).getAll(); r.onsuccess = () => { stores[s] = r.result; }; }
      tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error);
    });
    const rec = { id: 'before-v11', at: new Date().toISOString(), empty: !OLD_STORES.some(s => stores[s].length), stores };
    const sdb = await safetyDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = sdb.transaction('copies', 'readwrite');
        tx.objectStore('copies').put(rec);
        tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } finally { sdb.close(); }
  }

  return {
    safetyCopy, safetyRead,
    get: (store, key) => run(store, 'readonly', tx => tx.objectStore(store).get(key)),
    put: (store, value) => run(store, 'readwrite', tx => tx.objectStore(store).put(value)),
    remove: (store, key) => run(store, 'readwrite', tx => tx.objectStore(store).delete(key)),
    all: (store) => run(store, 'readonly', tx => tx.objectStore(store).getAll()),
    keys: (store) => run(store, 'readonly', tx => tx.objectStore(store).getAllKeys()),
    // Records whose id sorts between lower and upper (e.g. a week of "YYYY-MM-DD|..." logs).
    range: (store, lower, upper) => run(store, 'readonly', tx => tx.objectStore(store).getAll(IDBKeyRange.bound(lower, upper))),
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
