import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { sampleGameplay, summarizeSample } from '../../scripts/performance-metrics.mjs';
import { powerOn, runtimeFrame, waitForDesk } from '../browser/pixel-lab.mjs';

const romPath = process.env.PERF_ROM;
const backupPath = process.env.PERF_BACKUP;
const seconds = Number(process.env.PERF_OWNER_SECONDS || 300);
if (!Number.isInteger(seconds) || seconds < 300 || seconds > 900)
  throw new Error('Owner-game qualification requires 300 to 900 seconds of gameplay per scenario.');

test.skip(!romPath || !backupPath, 'Set PERF_ROM and PERF_BACKUP to the explicitly supplied private local files.');

async function openGame(page) {
  page.on('dialog', dialog => dialog.accept());
  await page.goto('./');
  await expect(page.locator('#scene')).toHaveAttribute('data-ready', 'true', { timeout: 90000 });
  await waitForDesk(page, { expandDock: true });
  await page.locator('#pickup').click();
  await page.locator('#tools-open').click();
  await page.locator('#rom-file').setInputFiles(romPath);
  await expect(page.locator('#game-title')).not.toHaveText('No cartridge');
  await powerOn(page);
  await expect(page.locator('#pause')).toBeEnabled({ timeout: 90000 });
  await page.locator('#tools-open').click();
  await page.locator('#checkpoint-slot').selectOption('manual');
  await page.locator('#backup-file').setInputFiles(backupPath);
  await expect(page.locator('#notice')).toContainText('Backup imported and stored', { timeout: 90000 });
  await page.locator('#tools-close').click();
  await page.locator('#scene-canvas').focus();
  return runtimeFrame(page);
}

// An owned native application, not a synthetic DOM blur or another browser tab.
function outsideBrowser(seconds) {
  const script = `
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object System.Windows.Forms.Form
$form.Text = 'BowserBOY external-focus qualification'
$form.Size = New-Object System.Drawing.Size(340,100)
$form.StartPosition = 'Manual'
$form.Location = New-Object System.Drawing.Point(0,0)
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = ${seconds * 1000}
$timer.Add_Tick({ $timer.Stop(); $form.Close() })
$form.Add_Shown({ $form.Activate(); $timer.Start() })
[System.Windows.Forms.Application]::Run($form)
$timer.Dispose()
$form.Dispose()
`;
  const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', data => { errors += data; });
  const finished = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`External-focus helper exited ${code}: ${errors}`)));
  });
  return { child, finished };
}

for (const scenario of ['normal', 'lights-off', '4x', 'external-focus']) {
  test(`private GBA ${scenario}: five minutes of active slot-one gameplay`, async ({ page, browser, baseURL, request }, testInfo) => {
    const report = { scenario, seconds, url: baseURL, browser: browser.version(), status: 'incomplete', errors: [] };
    page.on('pageerror', error => report.errors.push(error.message));
    let external;
    try {
      const rom = await readFile(romPath);
      report.romSha256 = createHash('sha256').update(rom).digest('hex');
      report.hostedFiles = {};
      for (const path of ['src/app.js', 'src/player.js', 'src/scene.js', 'src/audio.js']) {
        const response = await request.get(new URL(path, baseURL).href);
        expect(response.ok()).toBe(true);
        report.hostedFiles[path] = createHash('sha256').update(await response.body()).digest('hex');
      }
      const frame = await openGame(page);
      report.environment = await page.evaluate(async () => {
        const { view } = await import('./src/app.js'), gl = view.renderer.getContext();
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        return { gpu: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
          viewport: [innerWidth, innerHeight], drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          dpr: devicePixelRatio, autosave: document.querySelector('#autosave-toggle').getAttribute('aria-pressed') };
      });
      if (scenario === 'lights-off') {
        await page.locator('#lamp-toggle').click();
        await page.locator('#pear-open').click();
        await page.locator('#pear-toggle').click();
        await page.locator('#pear-open').click();
        await page.locator('#axolotl-open').click();
        await page.locator('#axolotl-toggle').click();
        await page.locator('#axolotl-open').click();
      } else if (scenario === '4x') {
        await page.locator('#quick-speed').click();
        await page.locator('[data-speed="4"]').click();
      }
      report.native = await frame.evaluate(() => ({
        shader: window.EJS_emulator.getSettingValue('shader'),
        fastForward: window.EJS_emulator.getSettingValue('fastForward'),
        ratio: window.EJS_emulator.getSettingValue('ff-ratio'),
      }));
      await page.locator('#scene-canvas').focus();
      await page.screenshot({ path: testInfo.outputPath('private-game-before.png') });
      const began = performance.now();
      let cycle = 0;
      let previous;
      await page.exposeFunction('bbaPerformanceTick', tick => {
        appendFileSync(testInfo.outputPath('live-fps.jsonl'), `${JSON.stringify(tick)}\n`);
        if (previous) {
          const elapsed = (tick.elapsedMs - previous.elapsedMs) / 1000;
          console.log(`LIVE ${scenario} ${Math.round(tick.elapsedMs / 1000)}s native=${((tick.nativeFrames - previous.nativeFrames) / elapsed).toFixed(2)} distinct=${((tick.distinctCoreFramesSubmitted - previous.distinctCoreFramesSubmitted) / elapsed).toFixed(2)} gpu=${((tick.gpuAcknowledgements - previous.gpuAcknowledgements) / elapsed).toFixed(2)}`);
        }
        previous = tick;
      });
      report.focus = [];
      report.diagnostics = [];
      const sampling = page.evaluate(sampleGameplay, { system: 'gba', seconds, live: true });
      const driving = (async () => {
        while (performance.now() - began < seconds * 1000) {
          const elapsed = (performance.now() - began) / 1000;
          if (scenario === 'external-focus' && !external && elapsed >= 120) {
            external = outsideBrowser(60);
            await expect.poll(() => page.evaluate(() => document.hasFocus()), { timeout: 10000 }).toBe(false);
          }
          if (scenario === 'external-focus' && external && elapsed >= 185 && !report.refocused) {
            await external.finished;
            await page.bringToFront();
            await page.locator('#scene-canvas').focus();
            report.refocused = true;
          }
          await page.keyboard.press('z');
          await page.keyboard.down(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'][Math.floor(cycle / 8) % 4]);
          await page.waitForTimeout(300);
          await page.keyboard.up(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'][Math.floor(cycle / 8) % 4]);
          if (cycle % 10 === 0) {
            report.focus.push(await page.evaluate(() => ({
              elapsed: performance.now(), focused: document.hasFocus(), visibility: document.visibilityState,
            })));
            report.diagnostics.push(await page.evaluate(async () => {
              const { view } = await import('./src/app.js'), now = performance.now();
              const emulator = document.querySelector('#runtime-mount iframe').contentWindow.EJS_emulator;
              const al = emulator.Module.AL, context = al.currentCtx;
              return { time: now, nativeFrame: emulator.gameManager.getFrameNum(),
                sceneFrame: view.renderer.info.render.frame, recoveryMs: view.nextPaint - now,
                fences: view.paintFences.map(f => now - f.submitted), nativeBusy: view.nativeBusy,
                lightPending: !!view.screenIllumination.pendingSample,
                lightChanged: view.screenIllumination.changed,
                audioState: context.audioCtx.state, audioTime: context.audioCtx.currentTime,
                sources: context.sources.filter(Boolean).map(s => ({
                  state: s.state, offset: s.bufOffset, start: s.bufStartTime, queue: s.bufQueue?.length,
                })),
                jsHeap: performance.memory?.usedJSHeapSize,
              };
            }));
          }
          cycle++;
          await page.waitForTimeout(200);
        }
      })();
      const [sample, input] = await Promise.allSettled([sampling, driving]);
      report.inputCycles = cycle;
      if (sample.status === 'fulfilled') {
        report.sample = summarizeSample(sample.value, 50);
        const windows = [], timeline = [{ elapsedMs: 0, nativeFrames: 0, sceneSubmissions: 0 }, ...sample.value.timeline];
        for (let index = 0; index + 20 < timeline.length; index += 20) {
          const a = timeline[index], b = timeline[index + 20], duration = (b.elapsedMs - a.elapsedMs) / 1000;
          windows.push({ start: a.elapsedMs / 1000, nativeFps: (b.nativeFrames - a.nativeFrames) / duration,
            sceneFps: (b.sceneSubmissions - a.sceneSubmissions) / duration });
        }
        report.windows = windows;
      }
      if (sample.status === 'rejected') throw sample.reason;
      if (input.status === 'rejected') throw input.reason;
      await page.screenshot({ path: testInfo.outputPath('private-game-after.png') });
      report.audio = await frame.evaluate(() => {
        const al = window.EJS_emulator.Module.AL, context = al.currentCtx;
        return { state: context.audioCtx.state, time: context.audioCtx.currentTime,
          sources: context.sources.filter(Boolean).map(s => ({
            state: s.state, offset: s.bufOffset, start: s.bufStartTime, queue: s.bufQueue?.length,
          })) };
      });
      expect(report.errors).toEqual([]);
      expect(report.sample.violations).toEqual([]);
      expect(report.windows.filter(w => w.start >= 20 && (w.nativeFps < 50 || w.sceneFps < 50)),
        'A five-minute average must not conceal a late-game collapse').toEqual([]);
      report.status = 'passed';
    } catch (error) {
      report.status = 'failed';
      report.error = error.message;
      throw error;
    } finally {
      if (external) {
        if (external.child.exitCode === null) external.child.kill();
        await external.finished.catch(error => { report.focusCleanup = error.message; });
      }
      console.log(`BOWSERBOY_OWNER_PERFORMANCE_JSON ${JSON.stringify(report)}`);
      await testInfo.attach('private-owner-performance', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
    }
  });
}
