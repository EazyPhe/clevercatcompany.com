import { defineConfig } from '@playwright/test';
import { join } from 'node:path';

const dir = process.env.W1_OUTPUT;
if (!dir) throw new Error('Use npm run review to allocate a fresh evidence directory.');
const baseURL = process.env.W1_BASE_URL;
const port = new URL(baseURL).port;
export default defineConfig({
  testDir: '.', testMatch: 'portfolio.spec.mjs', workers: 1, retries: 0, forbidOnly: true,
  timeout: 45_000, outputDir: join(dir, 'results'),
  reporter: [['list'], ['json', { outputFile: join(dir, 'playwright.json') }]],
  use: {
    baseURL, viewport: { width: 1440, height: 900 }, browserName: 'chromium',
    serviceWorkers: 'block', trace: 'retain-on-failure', screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port ' + port, cwd: process.cwd(),
    url: baseURL + '/work/', reuseExistingServer: false, timeout: 30_000,
  },
});
