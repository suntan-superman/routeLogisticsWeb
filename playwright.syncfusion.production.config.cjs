const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/syncfusion', testMatch: 'route-calendar.production.spec.js', fullyParallel: false, retries: 0, workers: 1,
  timeout: 30000, expect: { timeout: 10000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/syncfusion-production', open: 'never' }], ['junit', { outputFile: 'test-results/syncfusion-production-junit.xml' }]],
  outputDir: 'test-results/syncfusion-production', use: { baseURL: process.env.RL_SYNCFUSION_PRODUCTION_URL || 'https://route-logistics.com', ...devices['Desktop Chrome'], trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium-production', use: { ...devices['Desktop Chrome'] } }],
});

