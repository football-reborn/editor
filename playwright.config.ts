// The editor's browser tests: the site built with the test GitHub values under the real headers on 2142, one worker,
// Chromium, the phone, tablet and desktop sizes of the game's shape. Play has its own config and build (playwright.play.config.ts).
import { defineConfig } from '@playwright/test'

const PORT = 2142
const BASE_URL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: './e2e',
  testIgnore: ['**/play.spec.ts', '**/shelf.spec.ts'],
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  outputDir: './test-results',
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    baseURL: BASE_URL,
  },
  webServer: {
    command: `npm run build:e2e && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'phone',
      testMatch: /journey\.spec\.ts|access\.spec\.ts|publish\.spec\.ts|tasks\.spec\.ts|big\.spec\.ts/,
      use: { viewport: { width: 360, height: 780 }, hasTouch: true },
    },
    {
      name: 'tablet',
      testMatch: /journey\.spec\.ts|publish\.spec\.ts|tasks\.spec\.ts|big\.spec\.ts/,
      use: { viewport: { width: 1280, height: 800 }, hasTouch: true },
    },
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 } },
    },
  ],
})
