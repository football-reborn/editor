// The shelf tests: the built editor under its real headers and addresses through the test's own proxy, one worker, no retries,
// Chromium, Firefox and WebKit. npm run test:shelf builds first.
import { defineConfig } from '@playwright/test'

const PREVIEW_URL = 'http://127.0.0.1:2144'

export default defineConfig({
  testDir: './e2e',
  testMatch: /shelf\.spec\.ts/,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  outputDir: './test-results',
  reporter: [['list']],
  use: {
    ignoreHTTPSErrors: true,
  },
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port 2144 --strictPort`,
    url: PREVIEW_URL,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
