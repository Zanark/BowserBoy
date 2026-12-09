import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { powerOn, runtimeFrame, waitForDesk, reportSceneFailure } from './pixel-lab.mjs';

test.afterEach(reportSceneFailure);

test('live FPS panel separates native progress from LCD paints, handles pause and follows fullscreen', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  const panel = page.locator('#frame-rates');
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-fps-context]')).toContainText('No game');
  await expect(panel.locator('[data-fps="browser"]')).toHaveText(/\d+\.\d/);
  await expect(panel.locator('[data-fps="game"]')).toHaveText('--');
  await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    const source = document.createElement('canvas');
    source.width = 240; source.height = 160;
    window.fpsFixture = { source, frames: 0, paused: false };
    Object.defineProperties(source, {
      bbaNativeFrame: { get: () => window.fpsFixture.frames },
      bbaFrame: { get: () => `fixture:${window.fpsFixture.frames}` },
      bbaPaused: { get: () => window.fpsFixture.paused },
    });
    view.setScreen(source);
  });
  await expect(panel.locator('[data-fps="game"]')).toHaveText('0.0', { timeout: 10000 });
  await page.evaluate(() => { window.fpsFixture.frames += 240; });
  await expect.poll(async () => Number(await panel.locator('[data-fps="game"]').textContent())).toBeGreaterThan(100);
  await expect.poll(async () => Number(await panel.locator('[data-fps="lcd"]').textContent())).toBeLessThan(5);
  await page.evaluate(() => { window.fpsFixture.paused = true; });
  await expect(panel.locator('[data-fps-context]')).toContainText('Paused');
  await expect(panel.locator('[data-fps="game"]')).toHaveText('0.0');
  await page.evaluate(async () => {
    const screen = document.getElementById('screen-focus');
    screen.hidden = false;
    await screen.requestFullscreen();
  });
  await expect(page.locator('#screen-focus #frame-rates')).toBeVisible();
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.locator('#player > #frame-rates')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.evaluate(async () => { const { view } = await import('./src/app.js'); view.showPowerOff(); });
  await expect(panel.locator('[data-fps-context]')).toContainText('No game');
  await waitForDesk(page, { expandDock: true });
  await page.locator('#tools-open').click();
  const download = page.waitForEvent('download');
  await page.locator('#tools [data-download-performance]').click();
  const report = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(report.format).toBe('bowserboy-performance');
  expect(report.samples.some(sample => sample.game > 100)).toBe(true);
  expect(report.samples.some(sample => sample.paused && sample.game === 0)).toBe(true);
});

test('supplied local GBA exposes the native counter and live pause diagnostics', async ({ page }) => {
  test.skip(!!process.env.CI || !process.env.PERF_ROM || !process.env.PERF_BACKUP,
    'Private local-file functional check only, not sustained performance qualification.');
  test.setTimeout(240000);
  page.on('dialog', dialog => dialog.accept());
  await page.goto('./');
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  await waitForDesk(page, { expandDock: true });
  await page.locator('#pickup').click();
  await page.locator('#tools-open').click();
  await page.locator('#rom-file').setInputFiles(process.env.PERF_ROM);
  await expect(page.locator('#game-title')).not.toHaveText('No cartridge');
  await powerOn(page);
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await page.locator('#tools-open').click();
  await page.locator('#checkpoint-slot').selectOption('manual');
  await page.locator('#backup-file').setInputFiles(process.env.PERF_BACKUP);
  await expect(page.locator('#notice')).toContainText('Backup imported and stored', { timeout: 90000 });
  await page.locator('#tools-close').click();
  const frame = await runtimeFrame(page);
  expect(await frame.evaluate(() =>
    window.EJS_emulator.canvas.bbaNativeFrame === window.EJS_emulator.gameManager.getFrameNum())).toBe(true);
  await expect.poll(async () => Number(await page.locator('[data-fps="game"]').textContent()),
    { timeout: 15000 }).toBeGreaterThan(0);
  await page.locator('#tools-open').click();
  await page.locator('#pause').click();
  await expect(page.locator('[data-fps-context]')).toContainText('Paused');
  await expect(page.locator('[data-fps="game"]')).toHaveText('0.0');
});
