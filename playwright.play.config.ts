// The Play tests' own config: the editor built with VITE_GAME_URL=http://127.0.0.1:2143 into dist-play/ and served on 2142,
// and the small game page served on 2143. npm run test:play builds first.
import { defineConfig } from '@playwright/test'

const EDITOR_URL = 'http://127.0.0.1:2142'
const GAME_URL = 'http://127.0.0.1:2143'
const GAME_SERVER = `node --input-type=module -e "import http from 'node:http'; import { readFileSync } from 'node:fs'; const html = readFileSync('e2e/game-page.html'); http.createServer((request, response) => { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.setHeader('Cache-Control', 'no-store'); response.end(html) }).listen(2143, '127.0.0.1')"`

export default defineConfig({
  testDir: './e2e',
  testMatch: /play\.spec\.ts/,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  outputDir: './test-results',
  reporter: [['list']],
  use: {
    browserName: 'chromium',
    baseURL: EDITOR_URL,
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: `npx vite preview --outDir dist-play --host 127.0.0.1 --port 2142 --strictPort`,
      url: EDITOR_URL,
      reuseExistingServer: false,
    },
    {
      command: GAME_SERVER,
      url: GAME_URL,
      reuseExistingServer: false,
    },
  ],
})
