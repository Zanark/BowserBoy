// Historical feature contract. Restore only with the parked shelf implementation.
import { test } from '@playwright/test';
import { replayLibrary } from './game-library-fixtures.mjs';

for (const system of ['gba', 'ds']) {
  test(`actual original ${system} runtime replays A-B-A and shortcuts the current game`, async ({ page }) => {
    test.setTimeout(600000);
    await replayLibrary(page, system);
  });
}
