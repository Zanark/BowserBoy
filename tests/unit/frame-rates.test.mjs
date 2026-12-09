import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FrameRateHistory, FrameRateMeter } from '../../src/frame-rates.js';

const source = {};
const sample = (overrides = {}) => ({
  time: 1000, browserFrames: 60, source, nativeFrame: 60,
  displayFrames: 60, revision: 0, presentation: 'room', paused: false, hidden: false, ...overrides,
});
const empty = { browser: null, game: null, lcd: null };

test('diagnostic history stays bounded, chronological and honest about truncation and errors', () => {
  const history = new FrameRateHistory(3);
  history.add({ timeMs: 1, game: 60 });
  assert.deepEqual(history.report().samples, [{ timeMs: 1, game: 60 }]);
  assert.equal(history.report().truncated, false);
  history.add({ timeMs: 2, game: 2 });
  history.add({ timeMs: 3, error: 'Native counter unavailable' });
  assert.equal(history.report().truncated, false);
  history.add({ timeMs: 4, game: 0 });
  assert.deepEqual(history.report(), {
    capacity: 3, totalSamples: 4, truncated: true,
    samples: [{ timeMs: 2, game: 2 }, { timeMs: 3, error: 'Native counter unavailable' }, { timeMs: 4, game: 0 }],
  });
});

test('browser, real game progress and LCD submissions remain independent and uncapped', () => {
  const meter = new FrameRateMeter();
  assert.deepEqual(meter.sample(sample()), empty);
  assert.deepEqual(meter.sample(sample({ time: 3000, browserFrames: 180, nativeFrame: 540, displayFrames: 64 })),
    { browser: 60, game: 240, lcd: 2 });
  assert.deepEqual(meter.sample(sample({ time: 4000, browserFrames: 240, nativeFrame: 540, displayFrames: 64 })),
    { browser: 60, game: 0, lcd: 0 });
});

test('power, pause, source changes, restores and display-mode switches cannot produce false spikes', () => {
  for (const change of [{ source: {} }, { nativeFrame: 1 },
    { revision: 1, nativeFrame: 90000 }, { presentation: 'fullscreen' }]) {
    const meter = new FrameRateMeter();
    meter.sample(sample());
    assert.deepEqual(meter.sample(sample({ time: 2000, browserFrames: 120, ...change })),
      { ...empty, browser: 60 });
  }
  const meter = new FrameRateMeter();
  meter.sample(sample());
  assert.deepEqual(meter.sample(sample({ time: 2000, browserFrames: 120, paused: true })),
    { browser: 60, game: 0, lcd: 0 });
  assert.deepEqual(meter.sample(sample({ time: 3000, browserFrames: 180 })),
    { ...empty, browser: 60 });
  assert.deepEqual(meter.sample(sample({ time: 4000, browserFrames: 240, source: null })),
    { ...empty, browser: 60 });
});

test('hidden time is excluded and missing native counters fail explicitly', () => {
  const meter = new FrameRateMeter();
  meter.sample(sample());
  assert.deepEqual(meter.sample(sample({ time: 2000, hidden: true })), empty);
  assert.deepEqual(meter.sample(sample({ time: 20000 })), empty);
  assert.deepEqual(meter.sample(sample({ time: 21000, browserFrames: 120, nativeFrame: 120, displayFrames: 120 })),
    { browser: 60, game: 60, lcd: 60 });
  assert.throws(() => meter.sample(sample({ time: 22000, nativeFrame: undefined })), /unavailable or invalid/);
});
