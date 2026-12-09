import { defineConfig } from '@playwright/test';
import performanceConfig from './playwright.performance.config.mjs';

if (process.env.CI) throw new Error('Private owner-game qualification must run locally, not on a hosted runner.');

export default defineConfig(performanceConfig, {
  testMatch: 'owner-game.spec.mjs',
  timeout: 540000,
  globalTimeout: 2400000,
  use: { headless: false, launchOptions: { args: ['--mute-audio'] } },
});
