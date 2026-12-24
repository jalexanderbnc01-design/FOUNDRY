import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: /9f-sharing\.spec\.ts$/,
  outputDir: '../../.build-tmp/ui-9f-results',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['line'], ['json', { outputFile: '../../.build-tmp/ui-9f-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:3350', viewport: { width: 1440, height: 900 }, trace: 'off' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
