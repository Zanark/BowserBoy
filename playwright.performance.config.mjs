import { defineConfig } from '@playwright/test';

const seconds = Number(process.env.PERF_SECONDS || 60);
const floor = Number(process.env.PERF_MIN_FPS || 50);
const scale = Number(process.env.PERF_DEVICE_SCALE || 1);
const browser = process.env.PERF_BROWSER || 'msedge';
const baseURL = process.env.PERF_BASE_URL || 'https://zanark.github.io/BowserBoy/';
const target = new URL(baseURL);
if (!Number.isInteger(seconds) || seconds < 5 || seconds > 180)
  throw new Error('PERF_SECONDS must be an integer from 5 to 180; use at least 60 for a sustained run.');
if (!Number.isFinite(floor) || floor < 1 || floor > 60)
  throw new Error('PERF_MIN_FPS must be between 1 and 60.');
if (![1, 1.25, 1.5, 2].includes(scale)) throw new Error('Unsupported device scale.');
if (!['msedge', 'firefox'].includes(browser)) throw new Error('Choose msedge or firefox.');
if (target.href !== 'https://zanark.github.io/BowserBoy/' &&
    !(target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname)))
  throw new Error('Only the public BowserBoy deployment or an explicit loopback development server is supported.');

export default defineConfig({
  testDir: './tests/performance',
  timeout: seconds * 2500 + 360000,
  globalTimeout: seconds * 5000 + 780000,
  expect: { timeout: 30000 },
  workers: 1,
  retries: 0,
  reporter: [
    ['line'],
    ['html', { outputFolder: 'playwright-report/performance', open: 'never' }],
    ['json', { outputFile: 'test-results/performance/results.json' }],
  ],
  outputDir: 'test-results/performance/evidence',
  metadata: { baseURL, seconds, minimumFps: floor, deviceScaleFactor: scale },
  use: {
    browserName: browser === 'firefox' ? 'firefox' : 'chromium',
    ...(browser === 'msedge' ? { channel: 'msedge' } : {}),
    baseURL,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: scale,
    actionTimeout: 30000,
    navigationTimeout: 90000,
    screenshot: 'only-on-failure',
    trace: 'off',
    video: 'off',
  },
});
