const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/syncfusion', testMatch: 'route-calendar.spec.js', fullyParallel: false, retries: 0, workers: 1,
  timeout: 45000, expect: { timeout: 10000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/syncfusion', open: 'never' }], ['junit', { outputFile: 'test-results/syncfusion-junit.xml' }]],
  outputDir: 'test-results/syncfusion', use: { baseURL: 'http://127.0.0.1:4184', ...devices['Desktop Chrome'], trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'node node_modules/vite/bin/vite.js --config vite.syncfusion.config.js --host 127.0.0.1 --port 4184 --strictPort', cwd: 'routeLogisticsWeb', url: 'http://127.0.0.1:4184/tests/syncfusion/fixture.html', reuseExistingServer: !process.env.CI, timeout: 60000 },
});
