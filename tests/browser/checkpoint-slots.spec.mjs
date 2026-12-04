import { test, expect } from '@playwright/test';
import { waitForDesk } from './pixel-lab.mjs';

test('parked shelves do not preload games or expose boxes, and retain browser-local attachments', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandPanels: false });
  for (const selector of ['#console-actions', '#lighting-buttons', '#dock-actions']) await expect(page.locator(selector)).toBeHidden();
  await expect(page.locator('#game-library-open, #game-library')).toHaveCount(0);
  const before = await page.evaluate(async () => {
    const { view, library } = await import('./src/app.js');
    const { SaveStore } = await import('./src/save-store.js');
    const store = new SaveStore(); await store.open();
    await store.putLibrarySelection({ version: 1, gba: 'gba-1', ds: 'ds-1' });
    const selection = await store.getLibrarySelection();
    return { library, boxes: view.gameShelves.boxes.size, cards: view.deskObjects.length,
      visible: !!view.gameShelves.root.parent, selection };
  });
  expect(before).toMatchObject({ library: null, boxes: 0, cards: 0, visible: false });
  await page.reload();
  await waitForDesk(page);
  const after = await page.evaluate(async () => {
    const { SaveStore } = await import('./src/save-store.js');
    const store = new SaveStore(); await store.open();
    const selection = await store.getLibrarySelection();
    return { selection, frames: document.querySelectorAll('#ds-runtime-mount iframe, #runtime-mount iframe').length };
  });
  expect(after.selection).toEqual(before.selection);
  expect(after.frames).toBe(0);
});

test('DS legacy checkpoint migrates to Slot 1 and ten manual slots remain independent from autosave', async ({ page }) => {
  await page.goto('./player.html');
  const result = await page.evaluate(async () => {
    const { DS_RUNTIME } = await import('./src/ds-cartridge.js');
    const { DsSaveStore } = await import('./src/ds-store.js');
    const capture = value => ({ state: new Uint8Array([value]), sram: new Uint8Array([value + 1]) });
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('bowserboy-ds', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('checkpoints');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('checkpoints', 'readwrite');
        tx.objectStore('checkpoints').put({ ...capture(1), runtime: DS_RUNTIME, rom: 'legacy',
          createdAt: '2026-01-01T00:00:00.000Z' }, `${DS_RUNTIME}:legacy`);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    let store = new DsSaveStore(); await store.open();
    const legacy = await store.get('legacy', 'manual');
    await store.put('legacy', capture(10), 'manual10');
    await store.put('legacy', capture(4));
    await store.put('other-rom', capture(8), 'manual10');
    let error;
    try { await store.put('legacy', capture(11), 'manual11'); } catch (failure) { error = failure.message; }
    store.db.close(); store = new DsSaveStore(); await store.open();
    const slots = await store.getSlots('legacy');
    const automatic = await store.get('legacy');
    const other = await store.get('other-rom', 'manual10');
    store.db.close();
    return { legacy: [...legacy.state], one: [...slots.manual.state], ten: [...slots.manual10.state],
      empty: slots.manual9, count: Object.keys(slots).length, automatic: [...automatic.state],
      other: [...other.state], error };
  });
  expect(result).toEqual({ legacy: [1], one: [1], ten: [10], empty: null, count: 10,
    automatic: [4], other: [8], error: 'Unknown save slot.' });
});
