import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { createDemoRom } from '../../scripts/demo-rom.mjs';
import { nativeFrame, demoReady, powerOn, denyScreenWakeLock, waitForDesk, reportSceneFailure } from './pixel-lab.mjs';

test.afterEach(reportSceneFailure);

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const demoBytes = () => Buffer.from(createDemoRom());
const openTools = async (page) => {
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  if (!await page.locator('#tools').isVisible()) await page.locator('#tools-open').click();
};
const closeTools = async (page) => {
  if (await page.locator('#tools').isVisible()) await page.locator('#tools-close').click();
};
const startDemo = async (page) => {
  await openTools(page);
  await page.locator('#demo').click();
  await powerOn(page);
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await demoReady(page);
};
const upload = async (page, name = 'Pixel Lab.gba', bytes = demoBytes()) => {
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  await expect(page.locator('#rom-file')).toBeEnabled({ timeout: 90000 });
  await page.locator('#rom-file').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
  await powerOn(page);
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await demoReady(page);
};
const canvas = (page) => page.locator('#scene-canvas');
const image = async (page) => {
  const player = page.frames().find((frame) => frame.url().endsWith('player.html'));
  const png = await player.evaluate(async () => [...await window.EJS_emulator.gameManager.screenshot()]);
  await test.info().attach('native-frame', { body: Buffer.from(png), contentType: 'image/png' });
  return hash(Buffer.from(png));
};
const move = async (page, key = 'ArrowRight', duration = 180) => {
  await closeTools(page);
  if (!await canvas(page).evaluate(element => element === document.activeElement)) await canvas(page).click();
  const before = await nativeFrame(page);
  await page.keyboard.down(key);
  await page.waitForTimeout(duration);
  if (key.startsWith('Arrow')) await expect.poll(() => image(page)).not.toBe(hash(Buffer.from(before.png)));
  if (key === 'x') {
    const frame = page.frames().find((item) => item.url().endsWith('player.html'));
    await expect.poll(() => frame.evaluate(() => window.EJS_emulator.gameManager.getSaveFile()?.[0])).toBe(before.left);
  }
  await page.keyboard.up(key);
  await page.waitForTimeout(100);
};
const readStored = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const request = indexedDB.open('bowser-boy-advance');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction('games');
    const get = tx.objectStore('games').getAll();
    get.onsuccess = () => resolve(get.result);
    get.onerror = () => reject(get.error);
    tx.oncomplete = () => db.close();
  };
}));
const startSavedDemo = async (page, { expandPanels = true } = {}) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true, expandPanels });
  await startDemo(page);
  await openTools(page);
  await page.locator('#autosave-toggle').click();
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'false');
  await move(page);
  await move(page, 'x', 60);
  await openTools(page);
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('Checkpoint saved.');
  return image(page);
};

for (const system of ['gba', 'ds']) {
test(`${system} retains a short press until a native frame and cancels pending releases when paused`, async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  if (system === 'gba') await startDemo(page);
  else {
    await page.locator('#select-ds').click();
    await expect(page.locator('#scene')).toHaveAttribute('data-view', 'playing');
    await page.locator('#ds-open').click();
    await page.locator('#ds-demo').click();
    await expect(page.locator('#ds-status')).toContainText('DS cartridge running', { timeout: 90000 });
    if (await page.locator('#ds-tools').isVisible()) await page.locator('#ds-close').click();
  }
  const frame = page.frames().find(item => item.url().endsWith('player.html'));
  await frame.evaluate(() => {
    const game = window.EJS_emulator.gameManager;
    const getFrameNum = game.getFrameNum.bind(game), simulateInput = game.simulateInput.bind(game);
    window.shortPressProbe = { frame: getFrameNum(), calls: [], getFrameNum, simulateInput };
    game.getFrameNum = () => window.shortPressProbe.frame;
    game.simulateInput = (...args) => {
      window.shortPressProbe.calls.push(args[2]);
      return simulateInput(...args);
    };
  });
  const tap = () => frame.evaluate(() => {
    for (const type of ['keydown', 'keyup'])
      window.dispatchEvent(new KeyboardEvent(type, { code: 'ArrowRight', key: 'ArrowRight', bubbles: true }));
  });
  const calls = () => frame.evaluate(() => window.shortPressProbe.calls);
  try {
    await tap();
    expect(await calls(), 'Release must not overtake the first native frame').toEqual([1]);
    await frame.evaluate(() => window.shortPressProbe.frame++);
    await expect.poll(calls).toEqual([1, 0]);
    await page.locator('#scene-canvas').focus();
    await page.keyboard.down('ArrowRight');
    await expect.poll(calls).toEqual([1, 0, 1]);
    await tap();
    await frame.evaluate(() => window.shortPressProbe.frame++);
    await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await calls(), 'A released source must not cancel another held source').toEqual([1, 0, 1]);
    await page.keyboard.up('ArrowRight');
    await expect.poll(calls).toEqual([1, 0, 1, 0]);
    await tap();
    expect(await calls()).toEqual([1, 0, 1, 0, 1]);
    await page.locator(system === 'gba' ? '#tools-open' : '#ds-open').click();
    await page.locator(system === 'gba' ? '#pause' : '#ds-pause').click();
    await expect.poll(calls).toEqual([1, 0, 1, 0, 1, 0]);
    await frame.evaluate(() => window.shortPressProbe.frame++);
    await page.locator(system === 'gba' ? '#pause' : '#ds-pause').click();
    await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await calls(), 'Cancelled pending releases must not fire again').toEqual([1, 0, 1, 0, 1, 0]);
  } finally {
    await frame.evaluate(() => {
      const game = window.EJS_emulator.gameManager, probe = window.shortPressProbe;
      game.getFrameNum = probe.getFrameNum;
      game.simulateInput = probe.simulateInput;
      delete window.shortPressProbe;
    });
  }
});
}

test('informational and error popups disappear after five seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('./');
  await waitForDesk(page);
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const notice = page.locator('#notice');
  await page.locator('#scene').dispatchEvent('graphics-restored');
  await expect(notice).toBeVisible();
  await expect(notice).not.toHaveClass(/error/);
  await page.clock.fastForward(4999);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(1);
  await expect(notice).toBeHidden();
  await page.locator('#rom-file').setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not a ROM') });
  await expect(notice).toHaveClass(/error/);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(4999);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(1);
  await expect(notice).toBeHidden();
});

test('replacement popups receive five fresh seconds and manual dismissal remains immediate', async ({ page }) => {
  await page.clock.install();
  await page.goto('./');
  await waitForDesk(page);
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const notice = page.locator('#notice');
  await page.locator('#scene').dispatchEvent('graphics-restored');
  await expect(notice).toBeVisible();
  await page.clock.fastForward(4000);
  await page.locator('#rom-file').setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not a ROM') });
  await expect(notice).toHaveClass(/error/);
  await page.clock.fastForward(1000);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(3999);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(1);
  await expect(notice).toBeHidden();
  await page.locator('#scene').dispatchEvent('graphics-restored');
  await page.locator('#notice-dismiss').click();
  await expect(notice).toBeHidden();
  await page.clock.fastForward(4000);
  await page.locator('#scene').dispatchEvent('graphics-restored');
  await page.clock.fastForward(1000);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(4000);
  await expect(notice).toBeHidden();
});

test('native settings keep the live runtime, persist options and leave the LCD and power lifecycle intact', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  const nativeSettings = page.getByRole('button', { name: 'Advanced EmulatorJS settings', exact: true });
  await expect(nativeSettings).toBeDisabled();
  await expect(nativeSettings).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(nativeSettings).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await expect(nativeSettings).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 960, height: 720 });
  await startDemo(page);
  const runtime = page.frames().find((frame) => frame.url().endsWith('player.html'));
  const identity = await runtime.evaluate(() => window.settingsIdentity = crypto.randomUUID());
  await openTools(page);
  await expect(nativeSettings).toBeEnabled();
  await expect(nativeSettings).toBeInViewport({ ratio: 1 });
  await page.locator('#autosave-toggle').click();
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveText('Resume game');
  await page.locator('#native-open').click();
  await expect(page.locator('#frame-host')).toHaveAttribute('open', '');
  await expect(runtime.getByRole('button', { name: 'Graphics Settings', exact: true })).toBeVisible();
  const backdropFrame = await page.evaluate(async () => (await import('./src/app.js')).view.renderer.info.render.frame);
  await page.waitForTimeout(250);
  expect(await page.evaluate(async () => (await import('./src/app.js')).view.renderer.info.render.frame)).toBe(backdropFrame);
  expect(await runtime.evaluate(() => window.EJS_emulator.paused)).toBe(true);
  await runtime.evaluate(() => {
    window.settingsInputs = [];
    const game = window.EJS_emulator.gameManager;
    const simulate = game.simulateInput.bind(game);
    game.simulateInput = (...args) => { window.settingsInputs.push(args); return simulate(...args); };
  });
  await runtime.getByRole('button', { name: 'Graphics Settings', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(runtime.getByRole('button', { name: /^Shaders/ })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  expect(await runtime.evaluate(() => window.settingsInputs)).toEqual([]);
  await runtime.getByRole('button', { name: 'Graphics Settings', exact: true }).click();
  await page.locator('#frame-host').screenshot({ path: test.info().outputPath('native-settings.png') });
  await runtime.getByRole('button', { name: 'Speed Options', exact: true }).click();
  await runtime.getByRole('button', { name: /^Fast Forward Ratio/ }).click();
  await runtime.getByRole('button', { name: '2.0', exact: true }).click();
  expect(await runtime.evaluate(() => window.EJS_emulator.getSettingValue('ff-ratio'))).toBe('2.0');
  await runtime.getByRole('button', { name: /^Rewind Enabled/ }).click();
  await runtime.getByRole('button', { name: 'Enabled', exact: true }).click();
  expect(await runtime.evaluate(() => window.EJS_emulator.rewindEnabled)).toBe(false);
  await runtime.getByRole('button', { name: 'Speed Options', exact: true }).click();
  await runtime.getByRole('button', { name: 'Graphics Settings', exact: true }).click();
  await runtime.getByRole('button', { name: /^Shaders/ }).click();
  await runtime.getByRole('button', { name: 'CRT aperture', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#frame-host')).not.toHaveAttribute('open', '');
  await expect(page.locator('#tools')).toBeVisible();
  expect(await runtime.evaluate(() => window.settingsIdentity)).toBe(identity);
  expect(await runtime.evaluate(() => window.EJS_emulator.paused)).toBe(true);
  await expect(page.locator('#shader')).toHaveValue('crt-aperture.glslp');
  await page.locator('#mute').click();
  await expect(page.locator('#native-open')).toBeEnabled();
  expect(await runtime.evaluate(() => window.EJS_emulator.getSettingValue('shader'))).toBe('crt-aperture.glslp');

  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#native-open').click();
  await expect.poll(() => page.locator('#frame-host').evaluate((element) => {
    const box = element.getBoundingClientRect();
    return box.x >= 0 && box.y >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
  })).toBe(true);
  await expect(runtime.getByRole('button', { name: /^Shaders/ })).toBeVisible();
  await page.locator('#native-close').click();
  await expect(page.locator('#native-open')).toBeEnabled();
  await page.locator('#shader').selectOption('crt-geom.glslp');
  await expect(page.locator('#native-open')).toBeEnabled();
  expect(await runtime.evaluate(() => window.EJS_emulator.getSettingValue('shader'))).toBe('crt-geom.glslp');
  await page.setViewportSize({ width: 960, height: 720 });
  await closeTools(page);
  expect(await page.locator('#frame-host iframe').evaluate((frame) => frame.clientWidth)).toBe(720);
  await page.locator('#hardware-power').click();
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  await page.locator('#hardware-power').click();
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  const reboot = page.frames().find((frame) => frame.url().endsWith('player.html'));
  expect(await reboot.evaluate(() => window.EJS_emulator.getSettingValue('ff-ratio'))).toBe('2.0');
  expect(await reboot.evaluate(() => window.EJS_emulator.getSettingValue('shader'))).toBe('crt-geom.glslp');
  expect(await reboot.evaluate(() => window.EJS_emulator.rewindEnabled)).toBe(true);
  expect(await reboot.evaluate(() => window.EJS_emulator.settingsMenuOpen)).toBe(false);
  await openTools(page);
  await page.locator('#native-open').click();
  await expect(reboot.getByRole('button', { name: 'Graphics Settings', exact: true })).toBeVisible();
  await page.locator('#native-close').click();
  await expect(page.locator('#native-open')).toBeEnabled();
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  const resumed = page.frames().find((frame) => frame.url().endsWith('player.html'));
  expect(await resumed.evaluate(() => window.EJS_emulator.getSettingValue('ff-ratio'))).toBe('2.0');
});

test('enabling native VSync warns immediately about audio dropouts without overriding the choice', async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  await openTools(page);
  await page.locator('#autosave-toggle').click();
  await page.locator('#native-open').click();
  let runtime = page.frames().find(frame => frame.url().endsWith('player.html'));
  expect(await runtime.evaluate(() => window.EJS_emulator.getSettingValue('vsync'))).toBe('disabled');
  await runtime.getByRole('button', { name: 'Graphics Settings', exact: true }).click();
  await runtime.getByRole('button', { name: /^VSync/ }).click();
  await runtime.getByRole('button', { name: 'Enabled', exact: true }).click();
  const warning = page.locator('#native-notice-host #notice');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveClass(/error/);
  await expect(warning).toContainText('VSync is enabled');
  await expect(warning).toContainText('crackling, stutter and dropouts');
  await expect(warning).toContainText('Disable VSync');
  await warning.screenshot({ path: test.info().outputPath('vsync-warning.png') });
  expect(await runtime.evaluate(() => window.EJS_emulator.getSettingValue('vsync'))).toBe('enabled');
  await page.locator('#native-close').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('bowser-boy-advance-preferences')).emulatorOptions?.vsync)).toBe('enabled');
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  runtime = page.frames().find(frame => frame.url().endsWith('player.html'));
  await openTools(page);
  await expect(page.locator('#notice')).not.toContainText('VSync is enabled');
  await expect(page.locator('#notice')).not.toHaveClass(/error/);
  await page.locator('#native-open').click();
  await expect(warning).toContainText('VSync is enabled');
  expect(await runtime.evaluate(() => window.EJS_emulator.getSettingValue('vsync'))).toBe('enabled');
  await runtime.getByRole('button', { name: 'Graphics Settings', exact: true }).click();
  await runtime.getByRole('button', { name: /^VSync/ }).click();
  await runtime.getByRole('button', { name: 'Disabled', exact: true }).click();
  await expect(warning).toBeHidden();
  await runtime.getByRole('button', { name: /^VSync/ }).click();
  await runtime.getByRole('button', { name: 'Enabled', exact: true }).click();
  await expect(warning).toBeVisible();
});

test('screen shader menu exposes every native CRT preset, renders each and remembers the selection', async ({ page }, testInfo) => {
  page.on('dialog', dialog => dialog.accept());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  await expect(page.locator('#shader')).toHaveValue('crt-geom.glslp');
  await startDemo(page);
  const runtime = page.frames().find(frame => frame.url().endsWith('player.html'));
  const identity = await runtime.evaluate(() => window.shaderIdentity = crypto.randomUUID());
  const presets = await runtime.evaluate(() =>
    Object.keys(window.EJS_emulator.config.shaders).filter(key => key.startsWith('crt-')).sort());
  await openTools(page);
  expect(await page.locator('#shader option').evaluateAll(options =>
    options.filter(option => option.value.startsWith('crt-') && !option.disabled).map(option => option.value).sort()),
  'Every CRT preset actually supplied by the pinned runtime must be selectable').toEqual(presets);
  const samples = [];
  for (const shader of presets) {
    await page.locator('#shader').selectOption(shader);
    await expect(page.locator('#shader')).toBeEnabled();
    const sample = await runtime.evaluate(async (shader) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const emulator = window.EJS_emulator;
      const canvas = new OffscreenCanvas(emulator.canvas.width, emulator.canvas.height);
      const context = canvas.getContext('2d');
      context.drawImage(emulator.canvas, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let green = 0, hash = 2166136261;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 1] > 30 && data[i + 1] > data[i] * 1.3 && data[i + 1] > data[i + 2] * 1.3) green++;
        for (let channel = 0; channel < 3; channel++) hash = Math.imul(hash ^ data[i + channel], 16777619);
      }
      return { shader: emulator.getSettingValue('shader'), green, hash: hash >>> 0,
        presetMatches: emulator.Module.FS.readFile('/shader/shader.glslp', { encoding: 'utf8' }) ===
          emulator.config.shaders[shader].shader.value,
        identity: window.shaderIdentity };
    }, shader);
    samples.push(sample);
    expect(sample.shader).toBe(shader);
    expect(sample.presetMatches, `The real native core loads ${shader}, not a label-only choice`).toBe(true);
    expect(sample.green, `${shader} retains actual original-cartridge pixels`).toBeGreaterThan(5);
    expect(sample.identity).toBe(identity);
    const display = await page.evaluate(async () => {
      const { view } = await import('./src/app.js');
      return { curved: view.screenCurved,
        direct: view.source.matches('canvas[data-bba-display]') &&
          view.model.screen.material.isMeshBasicMaterial &&
          view.model.screen.material.map.image === view.source };
    });
    expect(display.curved).toBe(shader === 'crt-geom.glslp');
    expect(display.direct, 'Native video replaces the entire baked placeholder, with no host CRT pass').toBe(true);
  }
  await page.locator('#shader').selectOption('disabled');
  await expect(page.locator('#shader')).toBeEnabled();
  const unfiltered = await runtime.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const emulator = window.EJS_emulator;
    const context = new OffscreenCanvas(emulator.canvas.width, emulator.canvas.height).getContext('2d');
    context.drawImage(emulator.canvas, 0, 0);
    const { data } = context.getImageData(10, 10, 30, 30);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return { shader: emulator.getSettingValue('shader'), colors: colors.size };
  });
  expect(unfiltered).toEqual({ shader: 'disabled', colors: 1 });
  await testInfo.attach('native-crt-presets', { body: JSON.stringify(samples), contentType: 'application/json' });
  await page.locator('#shader').selectOption('crt-aperture.glslp');
  await expect(page.locator('#shader')).toBeEnabled();
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await openTools(page);
  await expect(page.locator('#shader')).toHaveValue('crt-aperture.glslp');
  const reboot = page.frames().find(frame => frame.url().endsWith('player.html'));
  expect(await reboot.evaluate(() => window.EJS_emulator.getSettingValue('shader'))).toBe('crt-aperture.glslp');
  await page.locator('#shader').selectOption('crt-geom.glslp');
  await expect(page.locator('#shader')).toBeEnabled();
  expect(await page.evaluate(async () => (await import('./src/app.js')).view.screenCurved)).toBe(true);
  expect(errors).toEqual([]);
});

test('static shell, responsive layout, errors, keyboard help and private-file boundaries', async ({ page, request }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByRole('heading', { name: 'BowserBOY', exact: true })).toBeVisible();
  await expect(page.locator('#tools')).not.toBeVisible();
  await expect(page.locator('#screen button')).toHaveCount(0);
  await expect(page.locator('#storage-badge')).toHaveText('LOCAL ONLY');
  await expect(page.locator('#save')).toBeDisabled();
  await page.locator('#rom-file').setInputFiles({ name: 'wrong.zip', mimeType: 'application/zip', buffer: Buffer.alloc(200) });
  await expect(page.locator('#notice')).toContainText('uncompressed .gba');
  await expect(page.locator('#empty-screen')).toBeVisible();
  await openTools(page);
  await page.getByRole('button', { name: 'How it works' }).click();
  await expect(page.locator('#help')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).not.toBeVisible();
  await page.locator('#notice-dismiss').click();
  await closeTools(page);
  await mkdir('docs/images', { recursive: true });
  await page.screenshot({ path: 'docs/images/prototype-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open cartridge and settings' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'docs/images/prototype-mobile.png', fullPage: true });
  for (const [width, height] of [[1366, 768], [844, 390], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const fits = await page.locator('#player').evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.x >= -1 && bounds.y >= -1 && bounds.right <= innerWidth + 1 &&
        bounds.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth;
    });
    expect(fits, `Console fits ${width}x${height}`).toBe(true);
  }
  for (const path of ['.git/config', '.agent-context/STATE.md', 'package.json']) {
    expect((await request.get(path)).status()).toBe(404);
  }
});

test('real mGBA renders, responds to input and restores manual progress', async ({ page }) => {
  const errors = [];
  const methods = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => methods.push(request.method()));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await denyScreenWakeLock(page);
  await startDemo(page);
  // Isolate manual backup actions from the periodic checkpoint's busy controls.
  await openTools(page);
  await page.locator('#autosave-toggle').click();
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'false');
  await closeTools(page);
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await expect(canvas(page)).toBeVisible();
  const initial = await image(page);
  await move(page);
  const moved = await image(page);
  expect(moved).not.toBe(initial);
  await move(page, 'x', 60);
  await openTools(page);
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('Checkpoint saved.');
  const checkpointImage = await image(page);
  const [record] = await readStored(page);
  expect(record.manual.state.byteLength).toBeGreaterThan(1000);
  expect(record.manual.sram?.byteLength).toBeGreaterThan(0);
  expect(record.runtime).toBe('emulatorjs-4.2.3-mgba');
  await move(page, 'ArrowDown');
  expect(await image(page)).not.toBe(checkpointImage);
  await openTools(page);
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('Quick-save checkpoint restored.');
  await expect.poll(() => image(page)).toBe(checkpointImage);
  expect(methods.every((method) => ['GET', 'HEAD'].includes(method))).toBe(true);
  expect(errors).toEqual([]);
});

test('native GBA portable backups restore exported progress', async ({ page }) => {
  const errors = [];
  const methods = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => methods.push(request.method()));
  page.on('dialog', (dialog) => dialog.accept());
  const checkpointImage = await startSavedDemo(page);
  const [record] = await readStored(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup', exact: false }).click();
  const download = await downloadPromise;
  const backupPath = await download.path();
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  expect(backup.rom).toBe(record.id);
  expect(backup.state.length).toBeGreaterThan(1000);
  await move(page, 'ArrowLeft');
  await page.locator('#backup-file').setInputFiles(backupPath);
  await expect(page.locator('#notice')).toContainText('Backup imported and stored');
  await expect.poll(() => image(page)).toBe(checkpointImage);
  expect(methods.every((method) => ['GET', 'HEAD'].includes(method))).toBe(true);
  expect(errors).toEqual([]);
});

test('native GBA reload restores saved progress under a renamed cartridge', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  const methods = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => methods.push(request.method()));
  page.on('dialog', (dialog) => dialog.accept());
  const checkpointImage = await startSavedDemo(page);
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await upload(page, 'Renamed cartridge.gba');
  await expect(page.locator('#notice')).toContainText('latest checkpoint has been restored');
  await expect.poll(() => image(page)).toBe(checkpointImage);
  await expect(page.locator('#game-title')).toHaveText('Renamed cartridge');
  expect(methods.every((method) => ['GET', 'HEAD'].includes(method))).toBe(true);
  expect(errors).toEqual([]);
});

test('native automatic checkpoint interval stores moved progress without pressing Save', async ({ page }) => {
  const errors = [];
  const methods = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => methods.push(request.method()));
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  // The actual automatic interval must write without pressing Save.
  await openTools(page);
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'true');
  const beforeAutomatic = (await readStored(page))[0]?.automatic?.createdAt;
  await move(page, 'ArrowUp', 100);
  await expect.poll(async () => (await readStored(page))[0]?.automatic?.createdAt, { timeout: 20000 }).not.toBe(beforeAutomatic);
  const savedRecords = await readStored(page);
  expect(savedRecords[0].automatic).toBeTruthy();
  expect(methods.every((method) => ['GET', 'HEAD'].includes(method))).toBe(true);
  expect(errors).toEqual([]);
});

test('native backups reject other ROMs and storage failure retains emergency export', async ({ page }) => {
  const errors = [];
  const methods = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => methods.push(request.method()));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  await openTools(page);
  await page.locator('#autosave-toggle').click();
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'false');
  await move(page);
  const originalImage = await image(page);
  await openTools(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup', exact: false }).click();
  const backupPath = await (await downloadPromise).path();
  const second = demoBytes();
  second[second.length - 1] ^= 1;
  await upload(page, 'Other cartridge.gba', second);
  await expect(page.locator('#restore')).toBeDisabled();
  await page.locator('#backup-file').setInputFiles(backupPath);
  await expect(page.locator('#notice')).toContainText('different ROM');
  expect(await image(page)).not.toBe(originalImage);
  await openTools(page);
  await page.locator('#autosave-toggle').click();
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    window.originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new DOMException('Storage quota exceeded', 'QuotaExceededError'); };
  });
  await openTools(page);
  await page.getByRole('button', { name: 'Save checkpoint', exact: true }).click();
  await expect(page.locator('#storage-badge')).toHaveText('SAVE ERROR');
  await expect(page.locator('#notice')).toContainText('could not be stored');
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#restore')).toBeDisabled();
  const emergencyDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup', exact: false }).click();
  expect((await emergencyDownload).suggestedFilename()).toMatch(/\.bba-save$/);
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.originalPut; });
  expect(methods.every((method) => ['GET', 'HEAD'].includes(method))).toBe(true);
  expect(errors).toEqual([]);
});

test('IndexedDB transactions retain both slots and reject aborted writes', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  const result = await page.evaluate(async () => {
    const { SaveStore } = await import('./src/save-store.js');
    const { RUNTIME } = await import('./src/cartridge.js');
    const store = new SaveStore();
    await store.open();
    const game = { id: 'test-storage', title: 'Storage test' };
    const capture = { state: new Uint8Array([1, 2, 3]), sram: null };
    await Promise.all([store.putSlot(game, 'manual', capture), store.putSlot(game, 'automatic', capture)]);
    const saved = await store.get(game.id);
    await store.putBattery(game, new Uint8Array([42]));
    const poweredOff = await store.get(game.id);
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { this.transaction.abort(); };
    let failed = 0;
    try {
      for (const write of [
        () => store.putSlot(game, 'manual', { ...capture, state: new Uint8Array([9]) }),
        () => store.putBattery(game, new Uint8Array([99])),
      ]) {
        try { await write(); }
        catch { failed++; }
      }
    }
    finally { IDBObjectStore.prototype.put = put; }
    const retained = await store.get(game.id);
    return {
      both: !!saved.manual && !!saved.automatic,
      runtime: saved.runtime === RUNTIME,
      failed,
      original: [...retained.manual.state],
      battery: [...retained.battery.sram],
      bootMode: retained.bootMode,
      checkpointMode: saved.bootMode,
      slotsRetained: !!poweredOff.manual && !!poweredOff.automatic,
    };
  });
  expect(result).toEqual({
    both: true, runtime: true, failed: 2, original: [1, 2, 3],
    battery: [42], bootMode: 'battery', checkpointMode: 'checkpoint', slotsRetained: true,
  });
});

test('blocked browser storage is explicit rather than a false save success', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Storage denied', 'SecurityError'); } });
  });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#storage-badge')).toHaveText('SAVE ERROR');
  await expect(page.locator('#notice')).toContainText('Progress has not been saved');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#upload')).toBeEnabled();
});

test('unavailable app save storage keeps power-cycle battery data explicitly session-only', async ({ page }) => {
  await page.addInitScript(() => {
    const open = indexedDB.open;
    indexedDB.open = function (name, ...args) {
      if (name === 'bowser-boy-advance') throw new DOMException('Application save storage denied', 'SecurityError');
      return open.call(this, name, ...args);
    };
  });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#storage-badge')).toHaveText('SAVE ERROR');
  await startDemo(page);
  await move(page, 'ArrowRight');
  await move(page, 'x', 60);
  const saved = await image(page);
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  await expect(page.locator('#notice')).toContainText('this page session only');
  await page.getByRole('button', { name: 'Turn power on', exact: true }).click();
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await expect.poll(() => image(page)).toBe(saved);
});

test('a failed runtime CDN request has a visible retryable error', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://cdn.emulatorjs.org/**', (route) => route.abort('failed'));
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  await page.locator('#demo').click();
  await expect(page.locator('#scene')).toHaveAttribute('data-cartridge', 'seated');
  expect(await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    return { moving: !!view.cartridgeMotion, visible: view.model.cartridge.visible, y: view.model.cartridge.position.y };
  })).toEqual({ moving: false, visible: true, y: 1.52 });
  await powerOn(page);
  await expect(page.locator('#notice')).toContainText('CDN could not be reached');
  await expect(page.locator('#loading-screen')).toBeHidden();
  await expect(page.locator('#tools-open')).toBeEnabled();
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#scene')).toHaveAttribute('data-cartridge', 'seated');
});

test.describe('touch layout', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('physical touch controls operate the core without covering the LCD', async ({ page }) => {
    await page.goto('./');
    await waitForDesk(page, { expandDock: true });
    await startDemo(page);
    await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
    const player = page.frameLocator('#frame-host iframe');
    const before = await image(page);
    const button = page.getByRole('button', { name: 'D-pad right', exact: true });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await expect.poll(() => image(page)).not.toBe(before);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect(player.locator('.ejs_virtualGamepad_parent')).not.toBeVisible();
    await expect(player.locator('.ejs_virtualGamepad_open')).not.toBeVisible();
    await expect(player.locator('.ejs_menu_bar')).not.toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'docs/images/pixel-lab-mobile.png', fullPage: true });
  });
});

test('remapped keyboard and sound preferences persist and physical inputs release correctly', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  await page.waitForTimeout(100);
  const original = await image(page);
  await canvas(page).click();
  await page.keyboard.down('z');
  await expect.poll(() => image(page)).not.toBe(original);
  await page.keyboard.up('z');
  await openTools(page);
  // Keep the independent 15-second checkpoint operation out of the remapping gesture.
  await page.locator('#autosave-toggle').click();
  await expect(page.locator('[data-binding="a"]')).toHaveText('Z');
  await expect(page.locator('[data-binding="b"]')).toHaveText('X');
  await page.locator('[data-binding="a"]').click();
  await page.keyboard.press('KeyX');
  await expect(page.locator('#key-status')).toContainText('already assigned');
  await page.keyboard.press('KeyC');
  await expect(page.locator('[data-binding="a"]')).toHaveText('C');
  await page.locator('#volume').press('End');
  await expect(page.locator('#volume')).toBeEnabled();
  await page.locator('#volume').press('ArrowLeft');
  await expect(page.locator('#volume-value')).toHaveText('99%');
  await expect(page.locator('#mute')).toBeEnabled();
  await page.locator('#mute').click();
  await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true');
  const frame = page.frames().find((item) => item.url().endsWith('player.html'));
  expect(await frame.evaluate(() => window.EJS_emulator.volume)).toBe(0);
  await closeTools(page);
  const beforeOldKey = await image(page);
  await move(page, 'z', 80);
  expect(await image(page)).toBe(beforeOldKey);
  await page.keyboard.down('c');
  await expect.poll(() => image(page)).not.toBe(beforeOldKey);
  await page.keyboard.up('c');
  const right = page.getByRole('button', { name: 'D-pad right', exact: true });
  const box = await right.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(right).toHaveClass(/pressed/);
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(right).not.toHaveClass(/pressed/);
  await page.waitForTimeout(100);
  const released = await image(page);
  await page.waitForTimeout(150);
  expect(await image(page)).toBe(released);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tools')).toBeVisible();
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  await expect(page.locator('[data-binding="a"]')).toHaveText('C');
  await expect(page.locator('#volume')).toHaveValue('99');
  await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true');
  await upload(page);
  const resumedFrame = page.frames().find((item) => item.url().endsWith('player.html'));
  expect(await resumedFrame.evaluate(() => window.EJS_emulator.volume)).toBe(0);
  await openTools(page);
  await page.locator('#reset-controls').click();
  await expect(page.locator('[data-binding="a"]')).toHaveText('Z');
});

test('blocked preference writes explicitly retain session-only controls and sound', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = function () { throw new DOMException('Preferences denied', 'SecurityError'); };
  });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  await page.locator('[data-binding="a"]').click();
  await page.keyboard.press('KeyC');
  await expect(page.locator('[data-binding="a"]')).toHaveText('C');
  await expect(page.locator('#preferences-status')).toContainText('this session only');
  await expect(page.locator('#notice')).toContainText('could not be remembered');
});

test('all shell buttons reach the core, mixed input releases safely, and fullscreen retains the console', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  await expect(page.locator('#notice')).toBeVisible();
  await page.locator('#notice-dismiss').click();
  await expect(page.locator('#notice')).toBeHidden();
  const frame = page.frames().find((item) => item.url().endsWith('player.html'));
  await frame.evaluate(() => {
    const manager = window.EJS_emulator.gameManager;
    const simulate = manager.simulateInput.bind(manager);
    window.inputTransitions = [];
    manager.simulateInput = (...args) => {
      window.inputTransitions.push(args);
      return simulate(...args);
    };
  });
  for (const [action, index] of [['up', 4], ['down', 5], ['left', 6], ['right', 7],
    ['a', 8], ['b', 0], ['l', 10], ['r', 11], ['start', 3], ['select', 2]]) {
    await page.locator(`[data-control="${action}"]`).click({ delay: 80 });
    await expect.poll(() => frame.evaluate((button) =>
      window.inputTransitions.some(([, id, value]) => id === button && value === 0), index)).toBe(true);
    expect(await frame.evaluate((button) =>
      window.inputTransitions.some(([, id, value]) => id === button && value === 1), index)).toBe(true);
  }
  await canvas(page).click();
  await frame.evaluate(() => { window.inputTransitions = []; });
  await page.keyboard.down('ArrowRight');
  const right = page.locator('[data-control="right"]');
  await expect(right).toHaveClass(/pressed/);
  await right.click({ delay: 80 });
  await expect(right).toHaveClass(/pressed/);
  await page.keyboard.up('ArrowRight');
  await expect(right).not.toHaveClass(/pressed/);
  expect(await frame.evaluate(() => window.inputTransitions)).toEqual([[0, 7, 1], [0, 7, 0]]);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tools')).toBeVisible();
  await expect(right).not.toHaveClass(/pressed/);
  await page.keyboard.up('ArrowRight');
  await page.screenshot({ path: 'docs/images/cartridge-drawer.png', fullPage: true });
  await page.locator('#fullscreen').click();
  await expect(page.locator('#tools')).not.toBeVisible();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('player');
  const fits = await page.locator('#player').evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return bounds.x >= -1 && bounds.y >= -1 && bounds.right <= innerWidth + 1 && bounds.bottom <= innerHeight + 1;
  });
  expect(fits).toBe(true);
  await openTools(page);
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveText('Resume game');
  expect(await frame.evaluate(() => window.EJS_emulator.paused)).toBe(true);
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveText('Pause game');
  expect(await frame.evaluate(() => window.EJS_emulator.paused)).toBe(false);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null);
});

test('supplied chrome website wordmark preserves both artwork assets and responsive header, but hides in play view', async ({ page, request }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  const logo = page.locator('.desk-heading img');
  await expect(logo).toBeVisible();
  await expect(page.locator('.desk-heading > span')).toHaveCount(0);
  for (const [file, digest] of [
    ['website-logo.png', '5e8ed0b2a4edb5f4bf43dc28b4757fc8206df395385e16af4235467998a31300'],
    ['logo.png', 'de93ade069a3f7f949497f057e48892aaceb9e9ff38b35026c4bebe017cef1a1'],
  ]) {
    const response = await request.get(`assets/${file}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
    expect(hash(await response.body())).toBe(digest);
  }
  const artwork = await logo.evaluate(async image => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let transparent = 0, white = 0;
    const pixels = canvas.width * canvas.height;
    for (let pixel = 0; pixel < pixels; pixel++) {
      if (data[pixel * 4 + 3] === 0) transparent++;
      if (data[pixel * 4 + 3] > 250 && Math.min(...data.subarray(pixel * 4, pixel * 4 + 3)) > 240) white++;
    }
    return { transparent: transparent / pixels, white, ratio: canvas.width / canvas.height,
      corners: [0, canvas.width - 1, pixels - canvas.width, pixels - 1].map(pixel => data[pixel * 4 + 3]) };
  });
  expect(artwork.transparent).toBeCloseTo(589657 / (2148 * 732), 5);
  expect(artwork.white).toBeGreaterThan(1000);
  expect(artwork.corners).toEqual([0, 0, 0, 0]);
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await logo.boundingBox();
    expect(bounds.width / bounds.height).toBeCloseTo(artwork.ratio, 2);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.locator('.desk-heading').screenshot({ path: test.info().outputPath(`logo-header-${width}.png`) });
    await page.locator('#pickup').click();
    await expect(page.locator('#scene')).toHaveAttribute('data-view', 'playing');
    await expect(logo).toBeHidden();
    await page.locator('#inspect').click();
    await expect(page.locator('#scene')).toHaveAttribute('data-view', 'inspecting');
    await expect(logo).toBeVisible();
    await page.locator('#inspect').click();
    await expect(page.locator('#scene')).toHaveAttribute('data-view', 'playing');
    await expect(logo).toBeHidden();
    await page.locator('#put-down').click();
    await expect(page.locator('#scene')).toHaveAttribute('data-view', 'table');
    await expect(logo).toBeVisible();
  }
});

test('first visit is off, original startup plays only on the power switch, and idle power survives refresh', async ({ page, request }) => {
  await page.addInitScript(() => {
    window.bootEvents = [];
    window.startupInk = 0;
    window.crtPatterns = new WeakMap();
    const createPattern = CanvasRenderingContext2D.prototype.createPattern;
    CanvasRenderingContext2D.prototype.createPattern = function (...args) {
      window.crtPatterns.set(this.canvas, (window.crtPatterns.get(this.canvas) ?? 0) + 1);
      return createPattern.apply(this, args);
    };
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      drawImage.apply(this, args);
      if (this.canvas !== window.startupSource || !args[0]?.src?.endsWith('/assets/logo.png')) return;
      if (args.length === 9 && args[1] + args[3] < args[0].width - .01) return;
      const probe = new OffscreenCanvas(240, 160).getContext('2d');
      probe.drawImage(this.canvas, 0, 0, 240, 160);
      const pixels = probe.getImageData(0, 30, 240, 90).data;
      let ink = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 170 && pixels[i + 1] > 150 && pixels[i + 2] > 180) ink++;
      window.startupInk = Math.max(window.startupInk, ink);
    };
    new MutationObserver((changes) => {
      for (const change of changes) window.bootEvents.push(change.target.getAttribute('data-booting'));
      if (!changes.some(change => change.target.getAttribute('data-booting') === 'true')) return;
      void (async () => {
        const { view } = await import('./src/app.js');
        window.startupSource = view.source;
      })();
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-booting'] });
  });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  expect(await page.locator('.desk-heading img').evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
  expect((await request.get('assets/star.png')).status()).toBe(200);
  await page.locator('#pickup').click();
  await page.getByRole('button', { name: 'Turn power on', exact: true }).click();
  await expect(page.locator('#scene')).toHaveAttribute('data-booting', 'true');
  await expect.poll(() => page.evaluate(() => window.startupInk)).toBeGreaterThan(100);
  expect(await page.evaluate(() => [window.startupSource.width, window.startupSource.height])).toEqual([960, 640]);
  await test.info().attach('original-startup', {
    body: await page.screenshot({ path: 'docs/images/startup.png' }), contentType: 'image/png',
  });
  await expect(page.locator('#scene')).toHaveAttribute('data-booting', 'false');
  const crt = await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    const contrast = (image, rows = 160) => {
      const step = image.height / rows;
      const x = Math.floor(image.width * .4), y = step * 8, width = Math.floor(image.width * .2);
      const { data } = image.getContext('2d').getImageData(x, y, width, step * 12);
      const phases = Array(step).fill(0);
      for (let row = 0; row < step * 12; row++)
        for (let column = 0; column < width; column++)
          for (let channel = 0; channel < 3; channel++)
            phases[row % step] += data[(row * width + column) * 4 + channel];
      return (phases[0] - phases[step - 1]) / (width * 12 * 3);
    };
    const { drawLcdCrt } = await import('./src/lcd-crt.js');
    const probe = document.createElement('canvas');
    probe.width = 720; probe.height = 480;
    const context = probe.getContext('2d');
    context.fillStyle = '#808080'; context.fillRect(0, 0, probe.width, probe.height);
    context.globalAlpha = .5; context.globalCompositeOperation = 'screen';
    drawLcdCrt(context);
    const center = [...context.getImageData(360, 240, 3, 1).data];
    const edge = [...context.getImageData(0, 0, 1, 1).data];
    const restored = { alpha: context.globalAlpha, composite: context.globalCompositeOperation };
    probe.width = 960; probe.height = 640;
    context.fillStyle = '#808080'; context.fillRect(0, 0, probe.width, probe.height);
    drawLcdCrt(context);
    const { DsController } = await import('./src/ds-controller.js');
    const { MeshBasicMaterial } = await import('three');
    const screens = [0, 1].map(() => ({ material: new MeshBasicMaterial() }));
    DsController.prototype.status.call({ model: { screens }, view: {} }, 'INSERT CARTRIDGE', 'OPEN DS CARTRIDGES');
    const ds = screens.map(screen => {
      const result = contrast(screen.material.map.image, 192);
      screen.material.map.dispose(); screen.material.dispose();
      return result;
    });
    const idle = view.model.screen.material.map.image;
    const gl = view.renderer.getContext(), debug = gl.getExtension('WEBGL_debug_renderer_info');
    window.idleCrtTexture = view.model.screen.material.map;
    return { startup: contrast(window.startupSource), idle: contrast(idle),
      startupPatterns: window.crtPatterns.get(window.startupSource),
      idlePatterns: window.crtPatterns.get(idle), version: window.idleCrtTexture.version,
      ds, center, edge, restored, resized: contrast(probe), resizePatterns: window.crtPatterns.get(probe),
      renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
  });
  await test.info().attach('built-in-crt', { body: JSON.stringify(crt), contentType: 'application/json' });
  expect(crt.startup, 'Actual startup pixels contain scanlines').toBeGreaterThan(1);
  expect(crt.idle, 'Actual empty-cartridge pixels contain scanlines').toBeGreaterThan(1);
  expect(crt.startupPatterns, 'Animated startup reuses one tiny CRT pattern').toBe(1);
  expect(crt.idlePatterns).toBe(1);
  expect(crt.ds.every(value => value > 1), 'Both actual DS status drawers bake scanlines').toBe(true);
  expect(crt.center[0]).toBeGreaterThan(crt.center[1]);
  expect(crt.center[5]).toBeGreaterThan(crt.center[4]);
  expect(crt.center[10]).toBeGreaterThan(crt.center[8]);
  expect(crt.edge[0], 'The corners have soft CRT shading').toBeLessThan(crt.center[0]);
  expect(crt.restored).toEqual({ alpha: .5, composite: 'screen' });
  expect(crt.resized).toBeGreaterThan(1);
  expect(crt.resizePatterns, 'A resized canvas replaces its cached mask once').toBe(2);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.idleCrtTexture.version),
    'Static idle CRT does not schedule texture repaints').toBe(crt.version);
  await expect(page.getByRole('button', { name: 'Turn power off', exact: true })).toBeEnabled();
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  expect(await page.evaluate(() => window.bootEvents.filter((value) => value === 'true'))).toHaveLength(1);
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'on');
  expect(await page.evaluate(() => window.bootEvents)).toEqual([]);
  await page.locator('#pickup').click();
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  expect(await page.evaluate(() => window.bootEvents)).toEqual([]);
});

test('inserting a cartridge does not power on, and refresh resumes the remembered powered cartridge without another boot animation', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  // Keep the separately tested autosave lock out of the physical power gesture.
  await page.locator('#autosave-toggle').click();
  await page.locator('#demo').click();
  await expect(page.locator('#hardware-power')).toBeEnabled();
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  await expect(page.locator('#game-title')).toHaveText('Pixel Lab');
  await page.locator('#pickup').click();
  await powerOn(page);
  await expect(page.locator('#scene')).toHaveAttribute('data-booting', 'true');
  await expect(page.locator('#notice')).toBeHidden();
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await demoReady(page);
  await openTools(page);
  await page.locator('#save').click();
  await expect(page.locator('#notice')).toContainText('Checkpoint saved.');
  const saved = await image(page);
  await page.addInitScript(() => {
    window.bootEvents = [];
    new MutationObserver((changes) => {
      for (const change of changes) window.bootEvents.push(change.target.getAttribute('data-booting'));
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-booting'] });
  });
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'on');
  await expect(page.locator('#pause')).toBeEnabled();
  await expect(page.locator('#game-title')).toHaveText('Pixel Lab');
  await expect.poll(() => image(page)).toBe(saved);
  expect(await page.evaluate(() => window.bootEvents)).toEqual([]);
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#scene')).toHaveAttribute('data-power', 'off');
  await expect(page.locator('#game-title')).toHaveText('Pixel Lab');
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
});

test('device storage upgrades old checkpoints intact and rejects interrupted power-state writes', async ({ page }) => {
  await page.addInitScript(() => {
    const request = indexedDB.open('bowser-boy-advance', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('games', { keyPath: 'id' });
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('games', 'readwrite');
      transaction.objectStore('games').put({ id: 'legacy', manual: { state: new Uint8Array([9, 8, 7]) } });
      transaction.oncomplete = () => db.close();
    };
  });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true');
  const result = await page.evaluate(async () => {
    const { SaveStore } = await import('./src/save-store.js');
    const store = new SaveStore();
    await store.open();
    await store.putDevice(true, null);
    const put = IDBObjectStore.prototype.put;
    let failed = false;
    try {
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        if (this.name === 'device') this.transaction.abort();
        return request;
      };
      await store.putDevice(false, null);
    } catch { failed = true; }
    finally { IDBObjectStore.prototype.put = put; }
    return {
      powered: (await store.getDevice()).powered,
      checkpoint: [...(await store.get('legacy')).manual.state],
      failed,
    };
  });
  expect(result).toEqual({ powered: true, checkpoint: [9, 8, 7], failed: true });
});

test('raw .sav export and import cold boot native battery progress, preserve slots and survive reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  page.on('dialog', dialog => dialog.accept());
  const expected = await startSavedDemo(page, { expandPanels: false });
  const original = page.frames().find(frame => frame.url().endsWith('player.html'));
  const nativeBytes = Buffer.from(await original.evaluate(() => [...window.EJS_emulator.gameManager.getSaveFile()]));
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export .sav', exact: true }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('Pixel Lab.sav');
  const bytes = await readFile(await download.path());
  expect(bytes).toEqual(nativeBytes);
  await move(page, 'ArrowDown');
  await move(page, 'ArrowLeft');
  await openTools(page);
  await page.locator('#save').click();
  await expect(page.locator('#notice')).toContainText('Checkpoint saved.');
  const [before] = await readStored(page);
  expect(await image(page)).not.toBe(expected);
  await page.locator('#backup-file').setInputFiles({ name: 'Android game.sav', mimeType: 'application/octet-stream', buffer: bytes });
  await expect(page.locator('#notice')).toContainText('Cartridge save imported and stored', { timeout: 90000 });
  await expect.poll(() => image(page)).toBe(expected);
  expect(original.isDetached()).toBe(true);
  const [after] = await readStored(page);
  for (const slot of ['manual', 'manual2', 'manual3', 'automatic']) expect(after[slot]).toEqual(before[slot]);
  expect(after.bootMode).toBe('battery');
  expect(Buffer.from(Object.values(after.battery.sram))).toEqual(bytes);
  const current = page.frames().find(frame => frame.url().endsWith('player.html'));
  expect(await current.evaluate(() => window.EJS_emulator.Module.FS.analyzePath('/game.state').exists)).toBe(false);
  await page.reload();
  await waitForDesk(page, { expandDock: true, expandPanels: false });
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await expect.poll(() => image(page)).toBe(expected);
});

test('raw .sav export uses live battery while paused even after browser saving fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startSavedDemo(page, { expandPanels: false });
  const original = page.frames().find(frame => frame.url().endsWith('player.html'));
  const checkpointBattery = Buffer.from(await original.evaluate(() => [...window.EJS_emulator.gameManager.getSaveFile()]));
  await move(page, 'ArrowLeft');
  await move(page, 'x', 60);
  await openTools(page);
  await page.locator('#pause').click();
  const liveBattery = Buffer.from(await original.evaluate(() => [...window.EJS_emulator.gameManager.getSaveFile()]));
  expect(liveBattery).not.toEqual(checkpointBattery);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (this.name === 'games') this.transaction.abort();
      return request;
    };
  });
  await page.locator('#save').click();
  await expect(page.locator('#storage-badge')).toHaveText('SAVE ERROR');
  await expect(page.locator('#export-sav')).toBeEnabled();
  const stored = await readStored(page);
  await original.evaluate(() => {
    window.EJS_emulator.gameManager.getState = () => { throw new Error('Raw export must not capture a checkpoint.'); };
  });
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export .sav', exact: true }).click();
  const download = await downloaded;
  expect(await readFile(await download.path())).toEqual(liveBattery);
  expect(await readStored(page)).toEqual(stored);
  expect(original.isDetached()).toBe(false);
  await expect(page.locator('#pause')).toHaveText('Resume game');
});

test('raw .sav export reports missing battery data and native errors without downloading', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  await expect(page.locator('#export-sav')).toBeDisabled();
  await startDemo(page);
  await openTools(page);
  const original = page.frames().find(frame => frame.url().endsWith('player.html'));
  const downloads = [];
  page.on('download', download => downloads.push(download));
  for (const value of ['missing', 'empty', 'error']) {
    await original.evaluate(value => {
      window.EJS_emulator.gameManager.getSaveFile = () => {
        if (value === 'error') throw new Error('Injected battery read failure');
        return value === 'missing' ? null : new Uint8Array();
      };
    }, value);
    await page.locator('#export-sav').click();
    await expect(page.locator('#notice')).toContainText(value === 'error' ?
      'Injected battery read failure' : 'No in-game cartridge save is available');
    await expect(page.locator('#export-sav')).toBeEnabled();
  }
  expect(downloads).toHaveLength(0);
  expect(original.isDetached()).toBe(false);
});

test('invalid or cancelled raw imports do not replace the game or stored progress', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  await page.locator('#autosave-toggle').click();
  await expect(page.locator('#autosave-toggle')).toHaveAttribute('aria-pressed', 'false');
  await startDemo(page);
  await openTools(page);
  await page.locator('#save').click();
  await expect(page.locator('#notice')).toContainText('Checkpoint saved.');
  const frame = page.frames().find(item => item.url().endsWith('player.html'));
  const before = await readStored(page);
  await page.locator('#backup-file').setInputFiles({ name: 'bad.sav', mimeType: 'application/octet-stream', buffer: Buffer.alloc(123) });
  await expect(page.locator('#notice')).toContainText('Unsupported GBA .sav size');
  expect(frame.isDetached()).toBe(false);
  expect(await readStored(page)).toEqual(before);
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#backup-file').setInputFiles({ name: 'cancel.sav', mimeType: 'application/octet-stream', buffer: Buffer.alloc(32768) });
  await expect(page.locator('#import')).toBeEnabled();
  expect(frame.isDetached()).toBe(false);
  expect(await readStored(page)).toEqual(before);
});

test('raw import storage failure preserves the live game and allows explicit session-only retry', async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await startSavedDemo(page);
  const original = page.frames().find(frame => frame.url().endsWith('player.html'));
  const bytes = Buffer.from(await original.evaluate(() => [...window.EJS_emulator.gameManager.getSaveFile()]));
  const before = await readStored(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (this.name === 'games') this.transaction.abort();
      return request;
    };
  });
  await page.locator('#backup-file').setInputFiles({ name: 'game.sav', mimeType: 'application/octet-stream', buffer: bytes });
  await expect(page.locator('#notice')).toContainText('running game has not been replaced');
  expect(original.isDetached()).toBe(false);
  expect(await readStored(page)).toEqual(before);
  await page.locator('#backup-file').setInputFiles({ name: 'game.sav', mimeType: 'application/octet-stream', buffer: bytes });
  await expect(page.locator('#notice')).toContainText('page session only', { timeout: 90000 });
  expect(original.isDetached()).toBe(true);
  expect(await readStored(page)).toEqual(before);
});

test('power switch destroys the runtime and cold boots only the in-game save, including after reload', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await openTools(page);
  // The timer has its own test; keep its disabled-control window out of power-switch gestures.
  await page.locator('#autosave-toggle').click();
  await closeTools(page);
  await startDemo(page);
  await expect(page.locator('#scene')).toHaveAttribute('data-cartridge', 'seated');
  await page.evaluate(() => {
    window.reinsertions = 0;
    new MutationObserver(changes => {
      if (changes.some(change => change.target.dataset.cartridge === 'inserting')) window.reinsertions++;
    }).observe(document.getElementById('scene'), { attributes: true, attributeFilter: ['data-cartridge'] });
  });
  await move(page, 'ArrowRight');
  await move(page, 'x', 60);
  const batteryImage = await image(page);
  const originalFrame = page.frames().find((item) => item.url().endsWith('player.html'));
  const savedX = await originalFrame.evaluate(() => window.EJS_emulator.gameManager.getSaveFile()[0]);
  expect(savedX).toBeGreaterThan(108);
  await move(page, 'ArrowLeft');
  await move(page, 'ArrowDown');
  await openTools(page);
  await page.locator('#save').click();
  await expect(page.locator('#notice')).toContainText('Checkpoint saved.');
  expect(await image(page)).not.toBe(batteryImage);
  const [before] = await readStored(page);
  await closeTools(page);
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  expect(originalFrame.isDetached()).toBe(true);
  await expect(page.getByRole('button', { name: 'Turn power on', exact: true })).toBeEnabled();
  await expect(page.locator('[data-control="a"]')).toBeDisabled();
  await expect.poll(() => page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    return { source: view.source, texture: view.model.screen.material.map, light: view.model.led.material.emissiveIntensity };
  })).toEqual({ source: null, texture: null, light: 0 });
  const [off] = await readStored(page);
  expect(off.manual).toEqual(before.manual);
  expect(off.battery.sram[0]).toBe(savedX);
  expect(off.bootMode).toBe('battery');

  await page.getByRole('button', { name: 'Turn power on', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Turn power off', exact: true })).toBeEnabled({ timeout: 90000 });
  await expect(page.locator('#notice')).toContainText('not a checkpoint');
  await expect.poll(() => image(page)).toBe(batteryImage);
  const restartedFrame = page.frames().find((item) => item.url().endsWith('player.html'));
  expect(await restartedFrame.evaluate(() => window.EJS_emulator.Module.FS.analyzePath('/game.state').exists)).toBe(false);
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
  expect(await page.evaluate(() => window.reinsertions)).toBe(0);
  await expect(page.locator('#scene')).toHaveAttribute('data-cartridge', 'seated');
  await page.reload();
  await waitForDesk(page, { expandDock: true });
  await upload(page, 'Renamed cartridge.gba');
  await expect.poll(() => image(page)).toBe(batteryImage);
  expect((await readStored(page))[0].manual).toEqual(before.manual);
});

test('power-off storage failure leaves the live game recoverable instead of discarding its save', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await startDemo(page);
  const frame = page.frames().find((item) => item.url().endsWith('player.html'));
  // Scope the injected write failure to the explicit power-off save.
  await page.locator('#quick-autosave').click();
  await expect(page.locator('#quick-autosave')).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => {
    window.originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new DOMException('Storage quota exceeded', 'QuotaExceededError'); };
  });
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('Power is still on');
  await expect(page.locator('#frame-host iframe')).toHaveCount(1);
  expect(frame.isDetached()).toBe(false);
  await expect(page.getByRole('button', { name: 'Turn power off', exact: true })).toBeEnabled();
  await openTools(page);
  await expect(page.locator('#export')).toBeEnabled();
  await expect(page.locator('#storage-badge')).toHaveText('SAVE ERROR');
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.originalPut; });
  await closeTools(page);
  await page.getByRole('button', { name: 'Turn power off', exact: true }).click();
  await expect(page.locator('#frame-host iframe')).toHaveCount(0);
});
