export function distribution(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: values.length,
    totalMs: values.reduce((sum, value) => sum + value, 0),
    p50Ms: sorted[Math.ceil(sorted.length * .5) - 1],
    p95Ms: sorted[Math.ceil(sorted.length * .95) - 1],
    maxMs: sorted.at(-1),
  };
}

export function summarizeSample(raw, minimumFps, enforceBudget = true) {
  if (!Number.isFinite(raw.elapsedMs) || raw.elapsedMs <= 0 ||
      ![raw.nativeFrames, raw.sceneSubmissions, raw.distinctCoreFramesSubmitted, raw.gpuAcknowledgements]
        .every(value => Number.isInteger(value) && value >= 0))
    throw new Error('Invalid or missing performance counters; no FPS result can be inferred.');
  const rate = value => value * 1000 / raw.elapsedMs;
  const result = {
    elapsedMs: raw.elapsedMs,
    nativeFps: rate(raw.nativeFrames),
    sceneSubmissionFps: rate(raw.sceneSubmissions),
    distinctCoreSubmissionFps: rate(raw.distinctCoreFramesSubmitted),
    gpuAcknowledgementFps: rate(raw.gpuAcknowledgements),
    rafFps: rate(raw.rafIntervalsMs.length),
    rafPacing: distribution(raw.rafIntervalsMs),
    scenePacing: distribution(raw.sceneIntervalsMs),
    renderWallTime: distribution(raw.renderDurationsMs),
    dsScreenCopyWallTime: distribution(raw.copyDurationsMs),
    longTasks: raw.longTasks,
    rafStallsOver100Ms: raw.rafIntervalsMs.filter(value => value > 100).length,
    counterResets: raw.counterResets,
    memory: raw.memory,
    timeline: raw.timeline,
    violations: [...raw.healthErrors],
    budgetEnforced: enforceBudget,
  };
  if (enforceBudget) {
    for (const [label, value] of [
      ['Native emulation', result.nativeFps],
      ['Distinct native frames submitted to the 3D scene', result.distinctCoreSubmissionFps],
      ['GPU-acknowledged scene frames', result.gpuAcknowledgementFps],
    ]) {
      if (value < minimumFps) result.violations.push(`${label}: ${value.toFixed(2)} FPS < ${minimumFps} FPS.`);
    }
    if (raw.counterResets) result.violations.push('Native frame counter reset during an uninterrupted sample.');
  }
  return result;
}

// Runs inside the real hosted page. Wrappers observe existing work, never replace its scheduler.
export async function sampleGameplay({ system, seconds, stress = false, live = false }) {
  const { view } = await import('./src/app.js');
  const mount = system === 'ds' ? '#ds-runtime-mount' : '#runtime-mount';
  const emulator = document.querySelector(`${mount} iframe`)?.contentWindow.EJS_emulator;
  if (!emulator?.gameManager || typeof emulator.gameManager.getFrameNum !== 'function')
    throw new Error('The hosted native core has no readable frame counter.');
  const gl = view.renderer.getContext();
  if (!view.paintSyncAvailable) throw new Error('GPU completion fences are unavailable; this run cannot qualify scene FPS.');
  const raw = {
    nativeFrames: 0, sceneSubmissions: 0, distinctCoreFramesSubmitted: 0, gpuAcknowledgements: 0,
    counterResets: 0, rafIntervalsMs: [], sceneIntervalsMs: [], renderDurationsMs: [],
    copyDurationsMs: [], healthErrors: [], timeline: [],
    longTasks: PerformanceObserver.supportedEntryTypes.includes('longtask') ? [] : null,
  };
  const health = message => { if (!raw.healthErrors.includes(message)) raw.healthErrors.push(message); };
  const memory = () => ({
    jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
    wasmHeapBytes: emulator.Module.HEAP8?.buffer.byteLength ?? null,
  });
  const readCounter = () => {
    const value = emulator.gameManager.getFrameNum();
    if (!Number.isInteger(value) || value < 0) throw new Error(`Invalid native frame counter: ${value}`);
    return value;
  };
  let previousNative = readCounter(), previousSubmitted = previousNative;
  if (live && typeof window.bbaPerformanceTick !== 'function')
    throw new Error('The live performance recorder is unavailable.');
  let lastRaf, lastScene, raf, observationError, pendingTelemetry;
  const fences = new Set(), began = performance.now(), initialMemory = memory();
  let lastTimeline = began, lastTelemetry = began - 5000;
  const render = view.render, controller = view.dsController, copy = controller.paintScreens;
  view.render = function (...args) {
    const before = this.lastPaint, fence = this.paintFence, start = performance.now();
    try { return render.apply(this, args); }
    finally {
      raw.renderDurationsMs.push(performance.now() - start);
      if (!this.paintSyncFailed && !gl.isContextLost()) {
        if (this.paintFences) {
          for (const tracked of fences) {
            if (!this.paintFences.some(pending => pending.sync === tracked)) {
              fences.delete(tracked);
              raw.gpuAcknowledgements++;
            }
          }
        } else if (fence && fence !== this.paintFence && fences.delete(fence)) {
          // Previously deployed builds serialize one fence rather than expose a queue.
          raw.gpuAcknowledgements++;
        }
      }
      if (this.lastPaint !== before) {
        const now = performance.now(), frame = readCounter();
        raw.sceneSubmissions++;
        if (frame !== previousSubmitted) raw.distinctCoreFramesSubmitted++;
        previousSubmitted = frame;
        if (lastScene !== undefined) raw.sceneIntervalsMs.push(now - lastScene);
        lastScene = now;
        if (this.paintFence) fences.add(this.paintFence);
      }
    }
  };
  controller.paintScreens = function (...args) {
    const copying = system === 'ds' && !!this.source, start = performance.now();
    try { return copy.apply(this, args); }
    finally { if (copying) raw.copyDurationsMs.push(performance.now() - start); }
  };
  const collect = () => {
    const frame = readCounter();
    if (frame >= previousNative) raw.nativeFrames += frame - previousNative;
    else raw.counterResets++;
    previousNative = frame;
    if (document.hidden) health('Document became hidden during measurement.');
    if (view.paintSyncFailed || gl.isContextLost()) health('Scene GPU synchronization/context failed.');
    const lights = system === 'ds' ? view.dsScreenIllumination : [view.screenIllumination];
    if (lights.some(light => light.failed || light.sampleError)) health('LCD light sampling failed during measurement.');
    if (system === 'ds' && !controller.source) health('DS screen copying lost its native source.');
  };
  const observer = raw.longTasks === null ? null : new PerformanceObserver(list =>
    raw.longTasks.push(...list.getEntries().map(entry => ({ startMs: entry.startTime - began, durationMs: entry.duration }))));
  observer?.observe({ type: 'longtask' });
  const tick = now => {
    try {
      if (lastRaf !== undefined) raw.rafIntervalsMs.push(now - lastRaf);
      lastRaf = now;
      collect();
      if (now - lastTimeline >= 500) {
        raw.timeline.push({ elapsedMs: now - began, nativeFrames: raw.nativeFrames,
          sceneSubmissions: raw.sceneSubmissions, gpuAcknowledgements: raw.gpuAcknowledgements });
        lastTimeline = now;
      }
      if (live && now - lastTelemetry >= 5000) {
        lastTelemetry = now;
        pendingTelemetry = window.bbaPerformanceTick({
          elapsedMs: now - began, nativeFrames: raw.nativeFrames,
          sceneSubmissions: raw.sceneSubmissions, distinctCoreFramesSubmitted: raw.distinctCoreFramesSubmitted,
          gpuAcknowledgements: raw.gpuAcknowledgements,
        }).catch(error => { observationError = error; });
      }
      raf = requestAnimationFrame(tick);
    } catch (error) { observationError = error; }
  };
  raf = requestAnimationFrame(tick);
  try {
    if (stress) {
      const deadline = began + (seconds + 120) * 1000;
      while (!window.bbaPerformanceStressFinished) {
        if (performance.now() > deadline) throw new Error('Checkpoint stress exceeded its measurement deadline.');
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } else await new Promise(resolve => setTimeout(resolve, seconds * 1000));
    await pendingTelemetry;
    if (observationError) throw observationError;
    collect();
    raw.elapsedMs = performance.now() - began;
    raw.memory = { before: initialMemory, after: memory() };
    if (emulator.paused) health('Native core is paused at the end of the sample.');
    if (document.querySelector('dialog[open]')) health('A modal obscures the measured gameplay.');
    return raw;
  } finally {
    cancelAnimationFrame(raf);
    observer?.disconnect();
    view.render = render;
    controller.paintScreens = copy;
    if (stress) delete window.bbaPerformanceStressFinished;
  }
}
