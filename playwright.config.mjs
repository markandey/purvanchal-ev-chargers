import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests', timeout: 120000, workers: 1, reporter: 'list',
  use: { baseURL: process.env.BASE_URL || 'http://localhost:8080/', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: process.env.BASE_URL ? undefined : { command: 'node scripts/serve.mjs 8080', url: 'http://localhost:8080/', reuseExistingServer: true },
});
