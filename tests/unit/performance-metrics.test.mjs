import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeSample } from '../../scripts/performance-metrics.mjs';

const sample = overrides => ({
  elapsedMs: 10000, nativeFrames: 600, sceneSubmissions: 600,
  distinctCoreFramesSubmitted: 600, gpuAcknowledgements: 599, counterResets: 0,
  rafIntervalsMs: Array(600).fill(1000 / 60), sceneIntervalsMs: Array(599).fill(1000 / 60),
  renderDurationsMs: [1, 3], copyDurationsMs: [], longTasks: null,
  healthErrors: [], timeline: [], memory: {}, ...overrides,
});

test('60 browser callbacks per second cannot hide a 5 FPS native core', () => {
  const result = summarizeSample(sample({ nativeFrames: 50, distinctCoreFramesSubmitted: 50 }), 50);
  assert.equal(result.rafFps, 60);
  assert.equal(result.nativeFps, 5);
  assert.equal(result.violations.length, 2);
});

test('a fast native core cannot qualify a stalled room or repeated LCD frame', () => {
  const result = summarizeSample(sample({ distinctCoreFramesSubmitted: 50, gpuAcknowledgements: 50 }), 50);
  assert.equal(result.nativeFps, 60);
  assert.equal(result.violations.length, 2);
});

test('intentional stress pauses are reported separately but health failures remain failures', () => {
  const raw = sample({ nativeFrames: 20, counterResets: 1, healthErrors: ['GPU context failed.'] });
  assert.deepEqual(summarizeSample(raw, 50, false).violations, ['GPU context failed.']);
  assert.equal(summarizeSample(raw, 50).violations.length, 3);
});

test('missing telemetry cannot become a successful zero/default result', () => {
  assert.throws(() => summarizeSample(sample({ elapsedMs: 0 }), 50), /Invalid or missing/);
  assert.throws(() => summarizeSample(sample({ nativeFrames: undefined }), 50), /Invalid or missing/);
});
