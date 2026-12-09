export class FrameRateHistory {
  constructor(capacity = 900) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Invalid diagnostic history capacity.');
    this.capacity = capacity;
    this.samples = [];
    this.total = 0;
  }
  add(sample) {
    this.samples[this.total % this.capacity] = sample;
    this.total++;
  }
  report() {
    const offset = this.total >= this.capacity ? this.total % this.capacity : 0;
    return {
      capacity: this.capacity, totalSamples: this.total, truncated: this.total > this.capacity,
      samples: this.samples.slice(offset).concat(this.samples.slice(0, offset)),
    };
  }
}

export class FrameRateMeter {
  sample(current) {
    const empty = { browser: null, game: null, lcd: null };
    if (current.hidden) {
      this.previous = null;
      return empty;
    }
    if (![current.time, current.browserFrames, current.displayFrames].every(Number.isFinite) ||
        (current.source && (!Number.isInteger(current.nativeFrame) || current.nativeFrame < 0))) {
      throw new Error('Live FPS counters are unavailable or invalid.');
    }
    const previous = this.previous;
    this.previous = current;
    if (!previous) return empty;
    const elapsed = current.time - previous.time;
    if (elapsed <= 0) throw new Error('The live FPS clock did not advance.');
    const rate = (next, before) => next >= before ? (next - before) * 1000 / elapsed : null;
    const browser = rate(current.browserFrames, previous.browserFrames);
    if (!current.source) return { ...empty, browser };
    if (current.paused) return { browser, game: 0, lcd: 0 };
    if (current.source !== previous.source || current.revision !== previous.revision ||
        current.presentation !== previous.presentation ||
        previous.paused || current.nativeFrame < previous.nativeFrame) return { ...empty, browser };
    return {
      browser,
      game: rate(current.nativeFrame, previous.nativeFrame),
      lcd: rate(current.displayFrames, previous.displayFrames),
    };
  }
}

export function showFrameRates(panel, read) {
  const meter = new FrameRateMeter();
  const history = new FrameRateHistory();
  let browserFrames = 0, raf, lastError;
  const tick = () => { browserFrames++; raf = requestAnimationFrame(tick); };
  const paint = () => {
    try {
      const current = { ...read(), time: performance.now(), browserFrames, hidden: document.hidden };
      const rates = meter.sample(current);
      history.add({
        timeMs: current.time, ...rates, system: current.system, paused: current.paused,
        hidden: current.hidden, focused: document.hasFocus(), presentation: current.presentation,
        browserFrames, nativeFrame: current.nativeFrame ?? null, displayFrames: current.displayFrames,
        revision: current.revision,
        context: current.context,
      });
      for (const name of ['browser', 'game', 'lcd']) {
        panel.querySelector(`[data-fps="${name}"]`).textContent = rates[name] === null ? '--' : rates[name].toFixed(1);
      }
      panel.querySelector('[data-fps-context]').textContent = [
        current.system.toUpperCase(),
        document.hidden ? 'Hidden' : current.paused ? 'Paused' : current.loading ? 'Loading' :
          !current.source ? 'No game' : rates.game === null ? 'Measuring' : document.hasFocus() ? 'Focused' : 'Unfocused',
      ].join(' / ');
      lastError = null;
    } catch (error) {
      meter.previous = null;
      history.add({ timeMs: performance.now(), error: error.message });
      for (const value of panel.querySelectorAll('[data-fps]')) value.textContent = '--';
      panel.querySelector('[data-fps-context]').textContent = 'FPS unavailable';
      if (lastError !== error.message) console.error('Live FPS diagnostics:', error);
      lastError = error.message;
    }
  };
  raf = requestAnimationFrame(tick);
  const timer = setInterval(paint, 1000);
  document.addEventListener('visibilitychange', paint);
  paint();
  return {
    report: () => ({
      format: 'bowserboy-performance', version: 1, exportedAt: new Date().toISOString(),
      timeOrigin: performance.timeOrigin, page: location.origin + location.pathname,
      userAgent: navigator.userAgent, ...history.report(),
    }),
    dispose: () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', paint);
    },
  };
}
