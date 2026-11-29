const {defineConfig, devices} = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {baseURL: 'http://127.0.0.1:8765', trace: 'retain-on-failure'},
  projects: [
    {name: 'desktop', use: {...devices['Desktop Chrome']}},
    {name: 'mobile', use: {...devices['Pixel 7']}},
  ],
  webServer: {
    command: `"${process.env.PYTHON || 'python'}" tests/browser/serve.py`,
    url: 'http://127.0.0.1:8765/healthz',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
