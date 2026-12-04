import { DS_RUNTIME, validateDsCapture } from './ds-cartridge.js';
import { MANUAL_SLOTS } from './cartridge.js';

export class DsSaveStore {
  async open() {
    if (!globalThis.indexedDB) throw new Error('DS saves need IndexedDB. Export a backup before leaving this session.');
    this.db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('bowserboy-ds', 2);
      let expired = false;
      const timer = setTimeout(() => { expired = true; reject(new Error('DS storage did not open. Close other copies and reload.')); }, 5000);
      request.onupgradeneeded = event => {
        if (event.oldVersion === 0) request.result.createObjectStore('checkpoints');
        else {
          const store = request.transaction.objectStore('checkpoints');
          const cursor = store.openCursor();
          cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) return;
            if (entry.key === `${DS_RUNTIME}:${entry.value.rom}`) store.put(entry.value, `${entry.key}:manual`);
            entry.continue();
          };
        }
      };
      request.onerror = () => { clearTimeout(timer); reject(request.error); };
      request.onblocked = () => { clearTimeout(timer); expired = true; reject(new Error('DS save storage is blocked. Close other copies and reload.')); };
      request.onsuccess = () => {
        clearTimeout(timer);
        if (expired) { request.result.close(); return; }
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
  }

  key(id, slot) {
    if (slot !== 'automatic' && !MANUAL_SLOTS.includes(slot)) throw new Error('Unknown save slot.');
    return `${DS_RUNTIME}:${id}${slot === 'automatic' ? '' : `:${slot}`}`;
  }

  async get(id, slot = 'automatic') {
    const key = this.key(id, slot);
    const saved = await this.transaction('readonly', store => store.get(key));
    if (saved !== undefined) {
      if (saved.runtime !== DS_RUNTIME || saved.rom !== id) throw new Error('Stored DS checkpoint identity is incompatible.');
      validateDsCapture(saved);
    }
    return saved ?? null;
  }

  async getSlots(id) {
    return Object.fromEntries(await Promise.all(MANUAL_SLOTS.map(async slot => [slot, await this.get(id, slot)])));
  }

  async latest(id) {
    const slots = await this.getSlots(id);
    return [await this.get(id), ...Object.values(slots)].filter(Boolean)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }

  async put(id, capture, slot = 'automatic') {
    const key = this.key(id, slot);
    validateDsCapture(capture);
    return this.transaction('readwrite', store => store.put({
      ...capture, runtime: DS_RUNTIME, rom: id, createdAt: new Date().toISOString(),
    }, key));
  }

  transaction(mode, action) {
    if (!this.db) return Promise.reject(new Error('DS storage is unavailable. Use Export checkpoint.'));
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('checkpoints', mode);
      let request;
      try { request = action(tx.objectStore('checkpoints')); }
      catch (error) { tx.abort(); reject(error); return; }
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('DS checkpoint transaction failed. Export a backup before leaving.'));
    });
  }
}
