import { test, expect } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { sampleGameplay, summarizeSample } from '../../scripts/performance-metrics.mjs';
import { powerOn, runtimeFrame, waitForDesk } from '../browser/pixel-lab.mjs';

const seconds = Number(process.env.PERF_SECONDS || 60);
const minimumFps = Number(process.env.PERF_MIN_FPS || 50);
let hostedFiles;

test.beforeAll(async ({ request, baseURL }) => {
  hostedFiles = {};
  for (const path of ['index.html', 'src/app.js', 'src/scene.js', 'src/player.js', 'src/ds-controller.js']) {
    const response = await request.get(new URL(path, baseURL).href);
    expect(response.ok(), `Hosted source ${path}: HTTP ${response.status()}`).toBe(true);
    hostedFiles[path] = createHash('sha256').update(await response.body()).digest('hex');
  }
});

async function collapseBars(page) {
  for (const [actions, toggle] of [
    ['#dock-actions', '#dock-toggle'], ['#console-actions', '#console-toggle'], ['#lighting-buttons', '#lighting-toggle'],
  ]) {
    if (await page.locator(actions).isVisible()) await page.locator(toggle).click();
  }
}

async function boot(page, system) {
  await page.goto('./');
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  await waitForDesk(page, { expandPanels: false });
  if (system === 'ds') {
    await page.locator('#console-toggle').click();
    await page.locator('#select-ds').click();
    await page.locator('#ds-open').click();
    await page.locator('#ds-demo').click();
    await expect.poll(() => page.evaluate(async () =>
      (await import('./src/app.js')).view.dsController.running), { timeout: 90000 }).toBe(true);
  } else {
    await page.locator('#console-toggle').click();
    if (await page.locator('#dock-actions').isHidden()) await page.locator('#dock-toggle').click();
    await page.locator('#pickup').click();
    await page.locator('#tools-open').click();
    await page.locator('#demo').click();
    await powerOn(page);
    await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  }
  await collapseBars(page);
}

async function stress(page, system, report) {
  const until = performance.now() + seconds * 1000;
  let cycle = 0;
  while (performance.now() < until) {
    const began = performance.now(), key = cycle % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.locator('#scene-canvas').focus();
    await page.keyboard.down(key);
    await page.waitForTimeout(250);
    await page.keyboard.up(key);
    if (cycle % 8 === 0) {
      if (await page.locator('#dock-actions').isHidden()) await page.locator('#dock-toggle').click();
      await page.locator('#quick-save').click();
      await page.locator('[data-checkpoint="manual10"]').click();
      await expect(page.locator(system === 'ds' ? '#ds-status' : '#notice')).toContainText('Slot 10');
      await page.locator('#quick-load').click();
      await page.locator('[data-checkpoint="manual10"]').click();
      await expect(page.locator(system === 'ds' ? '#ds-status' : '#notice')).toContainText('restored');
      await collapseBars(page);
    }
    report.stressActions.push({ cycle, durationMs: performance.now() - began });
    cycle++;
    await page.waitForTimeout(750);
  }
  await page.evaluate(() => { window.bbaPerformanceStressFinished = true; });
}

for (const system of ['ds', 'gba']) {
  test(`${system.toUpperCase()} hosted gameplay, checkpoint stress and recovery`, async ({ page, browser, baseURL }, testInfo) => {
    const report = {
      system, url: baseURL, minimumFps, requestedSampleSeconds: seconds,
      harnessCommit: process.env.GITHUB_SHA ?? null, hostedFiles,
      host: { platform: os.platform(), release: os.release(), cpu: os.cpus()[0].model,
        logicalCpus: os.cpus().length, ramBytes: os.totalmem(), runnerImage: process.env.ImageOS ?? null },
      browser: { name: process.env.PERF_BROWSER || 'msedge', version: browser.version(),
        headless: testInfo.project.use.headless ?? true },
      phases: {}, stressActions: [], pageErrors: [], consoleErrors: [], status: 'incomplete',
      limitations: [
        'Hosted Windows/Linux runners are not the reported Windows 11 laptop; inspect GPU/OS/browser metadata.',
        'Original lightweight homebrew only; not qualification of a commercial game.',
        'Submission/fence telemetry is not physical monitor scan-out or proof of every in-game animation changing.',
        'JS/WASM heap snapshots exclude GPU allocations and are not a memory-leak verdict.',
      ],
    };
    page.on('pageerror', error => report.pageErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
    try {
      const start = performance.now();
      await boot(page, system);
      report.startupMs = performance.now() - start;
      const frame = await runtimeFrame(page, system === 'ds' ? '#ds-runtime-mount' : '#runtime-mount');
      report.environment = await page.evaluate(async () => {
        const { view } = await import('./src/app.js'), gl = view.renderer.getContext();
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        return {
          userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency,
          deviceScale: devicePixelRatio, viewport: [innerWidth, innerHeight],
          drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          gpuDetailAvailable: !!debug, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          lighting: { lamp: view.lampOn, room: view.roomLightsOn, pear: view.pearOn, axolotl: view.axolotlOn },
        };
      });
      report.native = await frame.evaluate(() => ({
        frameCounterImplementation: String(window.EJS_emulator.gameManager.getFrameNum),
        shader: window.EJS_emulator.getSettingValue('shader'),
        vsync: window.EJS_emulator.getSettingValue('vsync'),
      }));
      await page.waitForTimeout(3000);
      report.phases.steady = summarizeSample(await page.evaluate(sampleGameplay, { system, seconds }), minimumFps);
      await page.evaluate(() => { window.bbaPerformanceStressFinished = false; });
      const [rawStress] = await Promise.all([
        page.evaluate(sampleGameplay, { system, seconds, stress: true }),
        stress(page, system, report),
      ]);
      report.phases.stress = summarizeSample(rawStress, minimumFps, false);
      await collapseBars(page);
      await page.waitForTimeout(3000);
      report.phases.recovery = summarizeSample(await page.evaluate(sampleGameplay, {
        system, seconds: Math.max(5, Math.floor(seconds / 2)),
      }), minimumFps);
      report.status = 'measured';
      const violations = Object.entries(report.phases).flatMap(([phase, sample]) =>
        sample.violations.map(message => `${phase}: ${message}`));
      violations.push(...report.pageErrors.map(message => `Uncaught page error: ${message}`));
      report.violations = violations;
      report.native.captureStage = 'after-timing';
      const nativePng = await frame.evaluate(async () => {
        let timer;
        try {
          const png = await Promise.race([
            window.EJS_emulator.gameManager.screenshot(),
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(new Error('Native framebuffer capture exceeded 30 seconds after timing.')), 30000);
            }),
          ]);
          return [...png];
        } finally { clearTimeout(timer); }
      });
      await testInfo.attach('original-homebrew-native-after-samples', { body: Buffer.from(nativePng), contentType: 'image/png' });
      const pixels = await frame.evaluate(async png => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
        context.drawImage(bitmap, 0, 0);
        const colors = new Set(), data = context.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < data.length; i += 4) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
        const result = { width: canvas.width, height: canvas.height, colors: colors.size };
        bitmap.close();
        return result;
      }, nativePng);
      report.native.afterSamplesPixels = pixels;
      expect([pixels.width, pixels.height]).toEqual(system === 'ds' ? [256, 384] : [240, 160]);
      expect(pixels.colors, 'Actual native homebrew framebuffer must not be blank').toBeGreaterThan(1);
      expect(violations, `${system.toUpperCase()} gameplay must meet the real ${minimumFps} FPS budget`).toEqual([]);
      report.status = 'passed';
    } catch (error) {
      report.status = 'failed';
      report.error = error.message;
      throw error;
    } finally {
      console.log(`BOWSERBOY_PERFORMANCE_JSON ${JSON.stringify(report)}`);
      await testInfo.attach('performance', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
      if (process.env.GITHUB_STEP_SUMMARY) {
        const rows = Object.entries(report.phases).map(([name, value]) =>
          `| ${name} | ${value.nativeFps.toFixed(2)} | ${value.distinctCoreSubmissionFps.toFixed(2)} | ${value.gpuAcknowledgementFps.toFixed(2)} | ${value.rafFps.toFixed(2)} | ${value.rafPacing?.maxMs.toFixed(1) ?? 'unavailable'} | ${value.budgetEnforced ? `${minimumFps} FPS` : 'intentional disruptive stress'} |`);
        appendFileSync(process.env.GITHUB_STEP_SUMMARY,
          `\n## ${system.toUpperCase()}: ${report.status}\n\n` +
          '| Phase | Native FPS | Distinct LCD submissions/s | GPU acknowledgements/s | rAF/s (not game FPS) | Worst rAF gap ms | Budget |\n' +
          '|---|---:|---:|---:|---:|---:|---|\n' + rows.join('\n') +
          `\n\nGPU: ${report.environment?.gpu ?? 'startup incomplete'}. ` +
          `Original homebrew; hosted bytes fingerprinted separately from harness commit. ` +
          `Host: ${report.host.platform}; browser: ${report.browser.name} ${report.browser.version}; ` +
          `headless: ${report.browser.headless}. Hosted runner != Windows 11 laptop. ` +
          `Full JSON receipt: BOWSERBOY_PERFORMANCE_JSON in the job log; no artifact upload.\n`);
      }
    }
  });
}
