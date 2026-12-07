import test from 'node:test';
import assert from 'node:assert/strict';
import { configureAudioBuffer } from '../../src/audio.js';

test('startup pre-roll uses the clock after native scheduler work', () => {
  let time = 10;
  const source = {
    state: 4114, bufStartTime: NaN, bufOffset: 0,
    context: { audioCtx: { get currentTime() { return time; } } },
  };
  const al = {
    updateSourceTime(source) {
      source.bufStartTime = time;
      time += .012;
      return 7;
    },
  };
  class GameManager {
    constructor() { this.Module = { AL: al }; }
    getRetroArchCfg() { return 'audio_latency = 64'; }
  }
  configureAudioBuffer(GameManager);
  new GameManager().getRetroArchCfg();
  assert.equal(al.updateSourceTime(source), 7);
  assert.ok(Math.abs(source.bufStartTime - time - .096) < 1e-12);
});

test('an already scheduled native source keeps its playback position', () => {
  const source = {
    state: 4114, bufStartTime: 9.5, bufOffset: .02,
    context: { audioCtx: { currentTime: 10 } },
  };
  const al = { updateSourceTime: () => 11 };
  class GameManager {
    constructor() { this.Module = { AL: al }; }
    getRetroArchCfg() { return 'audio_latency = 64'; }
  }
  configureAudioBuffer(GameManager);
  new GameManager().getRetroArchCfg();
  assert.equal(al.updateSourceTime(source), 11);
  assert.equal(source.bufStartTime, 9.5);
  assert.equal(source.bufOffset, .02);
});
