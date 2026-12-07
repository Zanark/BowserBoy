import { test, expect } from '@playwright/test';
import { installRoomPaintFixture, waitForDesk } from './pixel-lab.mjs';

test('DS control projection reuses settled occlusion while following camera, lid, cap and availability changes', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page, { expandDock: true });
  await page.locator('#select-ds').click();
  await expect(page.locator('#scene')).toHaveAttribute('data-view', 'playing');
  const result = await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    view.renderer.setAnimationLoop(null);
    const controller = view.dsController, control = view.ds.controls.get('a');
    const button = document.querySelector('[data-ds-control="a"]');
    const raycast = view.raycaster.intersectObject.bind(view.raycaster);
    let casts = 0;
    view.raycaster.intersectObject = (object, ...args) => {
      if (object === view.ds.lid) casts++;
      return raycast(object, ...args);
    };
    const project = () => {
      casts = 0;
      view.ds.root.updateMatrixWorld(true);
      view.camera.updateMatrixWorld(true);
      controller.projectControls();
      return { casts, left: button.style.left, top: button.style.top };
    };
    view.camera.position.x += .1;
    const first = project(), settled = project();
    controller.busy = true;
    const busy = project();
    const disabled = document.getElementById('ds-hardware-power').disabled;
    controller.busy = false;
    project();
    const enabled = !document.getElementById('ds-hardware-power').disabled;
    view.camera.position.x += .2;
    const camera = project();
    view.camera.fov += 1;
    view.camera.updateProjectionMatrix();
    const projection = project();
    view.ds.lid.rotation.x += .02;
    const lid = project();
    control.anchor.position.x += .1;
    const cap = project();
    view.width += 10;
    const viewport = project();
    view.mode = 'inspecting';
    view.ds.lid.rotation.x += .02;
    project();
    view.mode = 'playing';
    const revealed = project();
    return { first, settled, busy, disabled, enabled, camera, projection, lid, cap, viewport, revealed };
  });
  expect(result.first.casts).toBeGreaterThan(0);
  expect(result.settled.casts).toBe(0);
  expect(result.settled.left).toBe(result.first.left);
  expect(result.settled.top).toBe(result.first.top);
  expect(result.busy.casts).toBe(0);
  expect(result.disabled).toBe(true);
  expect(result.enabled).toBe(true);
  expect(result.camera.casts).toBeGreaterThan(0);
  expect(result.camera.left).not.toBe(result.first.left);
  expect(result.projection.casts).toBeGreaterThan(0);
  expect(result.lid.casts).toBeGreaterThan(0);
  expect(result.cap.casts).toBeGreaterThan(0);
  expect(result.cap.left).not.toBe(result.lid.left);
  expect(result.viewport.casts).toBeGreaterThan(0);
  expect(result.revealed.casts).toBeGreaterThan(0);
});

test('native frame events present the active GBA source and preserve monotonic room time', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page);
  const result = await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    view.renderer.setAnimationLoop(null);
    const render = view.render.bind(view), calls = [];
    view.render = time => { calls.push(time); };
    const old = document.createElement('canvas'), current = document.createElement('canvas');
    view.setScreen(old);
    old.dispatchEvent(new Event('bba-frame'));
    view.setScreen(current);
    old.dispatchEvent(new Event('bba-frame'));
    current.dispatchEvent(new Event('bba-frame'));
    view.console = 'ds';
    current.dispatchEvent(new Event('bba-frame'));
    view.console = 'gba';
    view.showPowerOff();
    current.dispatchEvent(new Event('bba-frame'));
    view.setScreen(current);
    view.showStatus('Test', 'Native source detached');
    current.dispatchEvent(new Event('bba-frame'));
    const future = performance.now() + 100;
    view.lastRender = future;
    render(future - 16);
    return { calls: calls.length, finiteTimes: calls.every(Number.isFinite), time: view.lastRender, future };
  });
  expect(result.calls).toBe(2);
  expect(result.finiteTimes).toBe(true);
  expect(result.time).toBe(result.future);
});

test('DS LCD copying follows native frame revisions and retains unversioned canvas support', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page);
  const result = await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    view.renderer.setAnimationLoop(null);
    const ds = view.dsController, source = document.createElement('canvas');
    source.width = 256; source.height = 384;
    ds.source = source; ds.loading = false;
    const { canvasTexture } = await import('./src/handheld.js');
    ds.outputs = ds.model.screens.map(screen => {
      const map = canvasTexture(256, 192, () => {});
      screen.material = screen.material.clone();
      screen.material.map = map;
      return map.image;
    });
    const context = source.getContext('2d');
    const paint = (frame, color) => {
      source.bbaFrame = frame;
      context.fillStyle = color; context.fillRect(0, 0, 256, 384);
      ds.paintScreens();
      return { version: ds.screenVersion, pixel: [...ds.outputs[0].getContext('2d').getImageData(0, 0, 1, 1).data] };
    };
    const first = paint('0:1', 'red'), unchanged = paint('0:1', 'blue');
    const advanced = paint('0:2', 'blue'), restored = paint('1:2', 'lime');
    const unversioned = paint(undefined, 'red'), repainted = paint(undefined, 'blue');
    ds.suspended = true; view.console = 'gba';
    const background = paint(undefined, 'lime'), frozen = paint(undefined, 'red');
    return { first, unchanged, advanced, restored, unversioned, repainted, background, frozen };
  });
  expect(result.first.pixel).toEqual([255, 0, 0, 255]);
  expect(result.unchanged).toEqual(result.first);
  expect(result.advanced.version).toBe(result.first.version + 1);
  expect(result.advanced.pixel).toEqual([0, 0, 255, 255]);
  expect(result.restored.version).toBe(result.advanced.version + 1);
  expect(result.restored.pixel).toEqual([0, 255, 0, 255]);
  expect(result.repainted.version).toBe(result.unversioned.version + 1);
  expect(result.repainted.pixel).toEqual([0, 0, 255, 255]);
  expect(result.frozen).toEqual(result.background);
});

test('asynchronous GPU LCD light sampling preserves color, rejects stale results and surfaces readback errors', async ({ page }) => {
  await page.goto('./');
  await waitForDesk(page);
  const result = await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    view.renderer.setAnimationLoop(null);
    const light = view.screenIllumination, renderer = view.renderer;
    await light.pendingSample;
    light.clear();
    const source = document.createElement('canvas');
    source.width = 24; source.height = 16;
    const context = source.getContext('2d');
    context.fillStyle = 'red'; context.fillRect(0, 0, 24, 8);
    context.fillStyle = 'blue'; context.fillRect(0, 8, 24, 8);
    const original = renderer.readRenderTargetPixelsAsync;
    try {
      light.update(source, 1000, 1, false);
      await light.pendingSample;
      light.update(source, 1016, 1, false);
      const mixed = { rgb: light.target.toArray(), intensity: light.light.intensity, settled: light.settled };
      source.width = 12; source.height = 8;
      context.fillStyle = 'lime'; context.fillRect(0, 0, 12, 8);
      light.update(source, 1500, 1);
      await light.pendingSample;
      light.update(source, 1516, 1, false);
      const smaller = light.target.toArray();
      source.width = 48; source.height = 32;
      context.fillStyle = 'white'; context.fillRect(0, 0, 48, 32);
      light.update(source, 1800, 1);
      await light.pendingSample;
      light.update(source, 1816, 1, false);
      const larger = light.target.toArray();
      let release, reads = 0;
      const gate = new Promise(resolve => { release = resolve; });
      renderer.readRenderTargetPixelsAsync = async function (...args) {
        reads++;
        const pixels = await original.apply(this, args);
        await gate;
        return pixels;
      };
      light.clear();
      light.update(source, 2000, 1, false);
      light.update(source, 2016, 1, false);
      const pending = light.pendingSample;
      light.clear();
      release();
      await pending;
      const stale = { rgb: light.target.toArray(), intensity: light.light.intensity, reads };
      renderer.readRenderTargetPixelsAsync = async () => { throw new Error('test GPU readback failed'); };
      light.update(source, 3000, 1, false);
      await light.pendingSample;
      let error;
      try { light.update(source, 3016, 1, false); } catch (failure) { error = failure.message; }
      return { mixed, smaller, larger, stale, error };
    } finally { renderer.readRenderTargetPixelsAsync = original; light.clear(); }
  });
  expect(result.mixed.rgb).toEqual([.5, 0, .5]);
  expect(result.mixed.intensity).toBe(6);
  expect(result.mixed.settled).toBe(true);
  expect(result.smaller).toEqual([0, 1, 0]);
  expect(result.larger).toEqual([1, 1, 1]);
  expect(result.stale).toEqual({ rgb: [0, 0, 0], intensity: 0, reads: 1 });
  expect(result.error).toBe('test GPU readback failed');
});

test('room GPU queue admits two actual paints, gates a third and retires completed fences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await waitForDesk(page);
  await expect.poll(() => page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    return !view.changed && !view.dsReflectionsDirty && !view.paintFence;
  })).toBe(true);
  await installRoomPaintFixture(page);
  const result = await page.evaluate(async () => {
    const { view } = await import('./src/app.js');
    view.renderer.setAnimationLoop(null);
    const gl = view.renderer.getContext(), wait = gl.clientWaitSync;
    const sizes = [], paints = [];
    try {
      gl.clientWaitSync = () => gl.TIMEOUT_EXPIRED;
      for (let i = 0; i < 3; i++) {
        view.changed = true;
        const before = view.lastPaint;
        view.render(Math.max(view.nextPaint ?? 0, view.lastRender + 16));
        sizes.push(view.paintFences.length);
        paints.push(view.lastPaint !== before);
      }
    } finally { gl.clientWaitSync = wait; }
    await window.roomPaintFixture.waitForGpu();
    view.changed = false;
    view.render(view.lastRender + 16);
    const remaining = view.paintFences.length;
    view.changed = true;
    await window.roomPaintFixture.paint(Math.max(view.nextPaint, view.lastRender + 16));
    return { sizes, paints, remaining, resumed: view.paintFences.length, failed: !!view.paintSyncFailed };
  });
  expect(result).toEqual({ sizes: [1, 2, 2], paints: [true, true, false], remaining: 0, resumed: 1, failed: false });
});

for (const system of ['gba', 'ds']) {
  test(`${system.toUpperCase()} LCD-only paints preserve full-room pixels at DPR 1 and 2`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 600 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await waitForDesk(page, { expandDock: true });
    await page.locator(system === 'ds' ? '#select-ds' : '#pickup').click();
    await expect.poll(() => page.evaluate(async () => {
      const { view } = await import('./src/app.js');
      return !view.transition && !view.changed && !view.dsReflectionsDirty;
    })).toBe(true);
    await installRoomPaintFixture(page);
    const results = await page.evaluate(async system => {
      const { view } = await import('./src/app.js'), THREE = await import('three');
      const renderer = view.renderer;
      renderer.setAnimationLoop(null);
      await Promise.all([view.screenIllumination, ...view.dsScreenIllumination].map(light => light.pendingSample));
      const source = document.createElement('canvas'), context = source.getContext('2d');
      source.width = system === 'ds' ? 256 : 240;
      source.height = system === 'ds' ? 384 : 160;
      source.bbaFrame = 0;
      const draw = reverse => {
        context.fillStyle = reverse ? 'blue' : 'red';
        context.fillRect(0, 0, source.width / 2, source.height);
        context.fillStyle = reverse ? 'red' : 'blue';
        context.fillRect(source.width / 2, 0, source.width / 2, source.height);
        source.bbaFrame++;
      };
      draw(false);
      if (system === 'gba') view.setScreen(source);
      else {
        const ds = view.dsController;
        ds.source = source; ds.powered = true; ds.loading = false;
        ds.outputs = ds.model.screens.map(screen => {
          const output = document.createElement('canvas');
          output.width = 256; output.height = 192;
          const map = new THREE.CanvasTexture(output);
          map.colorSpace = THREE.SRGBColorSpace;
          screen.material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
          return output;
        });
        ds.paintScreens();
      }
      const lights = [view.screenIllumination, ...view.dsScreenIllumination];
      // Hold equal-average test patterns at their exact settled illumination.
      for (const [index, light] of lights.entries()) {
        light.clear();
        const image = index === 0 ? view.source ?? view.model.screen.material.map?.image :
          view.dsController.powered ? view.ds.screens[index - 1].material.map?.image : null;
        light.sampledSource = image;
        light.nextSample = Infinity;
        if (image && (system === 'gba' ? index === 0 : index > 0)) {
          light.target.setRGB(.5, 0, .5);
          light.current.copy(light.target);
        }
      }
      let lastPaint;
      const original = renderer.render.bind(renderer);
      renderer.render = (scene, camera) => {
        const result = original(scene, camera);
        if (scene === view.scene) lastPaint = { cropped: renderer.getScissorTest(), calls: renderer.info.render.calls,
          matrixWorldAutoUpdate: scene.matrixWorldAutoUpdate,
          changed: view.changed, lights: lights.map(light => ({ changed: light.changed, settled: light.settled })),
          reflections: view.dsReflectionsDirty, exposure: renderer.toneMappingExposure };
        return result;
      };
      const pixels = () => {
        const gl = renderer.getContext(), data = new Uint8Array(view.canvas.width * view.canvas.height * 4);
        gl.readPixels(0, 0, view.canvas.width, view.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const paint = () => window.roomPaintFixture.paint(Math.max(view.nextPaint, view.lastRender + 16));
      const results = [];
      const masks = [];
      view.scene.traverse(object => masks.push([object, object.layers.mask]));
      const liveLight = system === 'gba' ? view.screenIllumination : view.dsScreenIllumination[0];
      view.changed = true;
      for (const ratio of [1, 2]) {
        renderer.setPixelRatio(ratio);
        await paint();
        const resizeFullPaint = !lastPaint.cropped;
        draw(ratio === 1);
        liveLight.nextSample = 0;
        await paint();
        const partial = pixels(), observed = lastPaint;
        const pendingDuringPaint = !!liveLight.pendingSample;
        await liveLight.pendingSample;
        liveLight.nextSample = Infinity;
        const screens = [view.model.screen, ...view.ds.screens];
        const orders = screens.map(screen => screen.renderOrder);
        for (const screen of screens) screen.renderOrder = 0;
        original(view.scene, view.camera);
        const fullCalls = renderer.info.render.calls;
        const full = pixels();
        screens.forEach((screen, index) => { screen.renderOrder = orders[index]; });
        let changedPixels = 0, maxDifference = 0;
        for (let i = 0; i < full.length; i += 4) {
          let changed = false;
          for (let c = 0; c < 4; c++) {
            const difference = Math.abs(full[i + c] - partial[i + c]);
            maxDifference = Math.max(maxDifference, difference);
            changed ||= difference > 0;
          }
          if (changed) changedPixels++;
        }
        view.camera.fov += 1;
        view.camera.updateProjectionMatrix();
        await paint();
        results.push({ ratio, ...observed, fullCalls, changedPixels, maxDifference, pendingDuringPaint, resizeFullPaint, cameraFullPaint: !lastPaint.cropped,
          scissorRestored: !renderer.getScissorTest(), matricesRestored: view.scene.matrixWorldAutoUpdate,
          layersRestored: masks.every(([object, mask]) => object.layers.mask === mask), width: view.canvas.width });
      }
      return results;
    }, system);
    for (const result of results) {
      expect(result.cropped, JSON.stringify(results)).toBe(true);
      expect(result.changedPixels).toBe(0);
      expect(result.maxDifference).toBe(0);
      expect(result.calls).toBeLessThan(result.fullCalls);
      expect(result.cameraFullPaint).toBe(true);
      expect(result.resizeFullPaint).toBe(true);
      expect(result.pendingDuringPaint).toBe(true);
      expect(result.scissorRestored).toBe(true);
      expect(result.matrixWorldAutoUpdate).toBe(false);
      expect(result.matricesRestored).toBe(true);
      expect(result.layersRestored).toBe(true);
      expect(result.width).toBe(844 * result.ratio);
    }
  });
}
