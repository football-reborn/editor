// The cookie notice and the anonymous count in the browser: the built dist served at https://editor.footballreborn.com under its
// real policy, the count host answered by page.route, and the local host left quiet.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test as base, type Page } from '@playwright/test'

import { headersFor, parseHeaders } from '../build-tools/headers.ts'
import { corsHeaders } from './help.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const EDITOR = 'https://editor.footballreborn.com'
const COUNT = 'https://www.footballreborn.com/count'
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.json': 'application/json',
  '.txt': 'text/plain',
}

const test = base.extend<{ faults: string[] }>({
  faults: [async ({ page }, use) => {
    const faults: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') faults.push(`console: ${message.text()}`)
    })
    page.on('pageerror', (error) => { faults.push(`pageerror: ${error.message}`) })
    await use(faults)
    expect(faults).toEqual([])
  }, { auto: true }],
})

interface CountCall {
  method: string
  headers: Record<string, string>
  body: string
}

/** Serves the built dist at the editor's address with the policy of its first _headers block on the document. */
async function serveDist(page: Page): Promise<void> {
  const rules = parseHeaders(await readFile(path.join(DIST, '_headers'), 'utf8'))
  const csp = headersFor(rules, '/')['Content-Security-Policy']
  await page.route(`${EDITOR}/**`, async (route) => {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname)
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
    const file = path.resolve(DIST, relative)
    if (file !== path.join(DIST, 'index.html') && !file.startsWith(`${DIST}${path.sep}`)) {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })
      return
    }
    try {
      const body = await readFile(file)
      const extension = path.extname(file)
      const headers: Record<string, string> = { 'content-type': TYPES[extension] ?? 'application/octet-stream' }
      if (extension === '.html' && csp !== undefined) headers['content-security-policy'] = csp
      await route.fulfill({ status: 200, headers, body })
    } catch {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })
    }
  })
}

/** Answers the count host with 204 and CORS headers and records every request made to it. */
async function mockCount(page: Page): Promise<CountCall[]> {
  const calls: CountCall[] = []
  await page.route(COUNT, async (route) => {
    const request = route.request()
    calls.push({ method: request.method(), headers: request.headers(), body: request.postData() ?? '' })
    await route.fulfill({ status: 204, headers: { ...corsHeaders, 'access-control-allow-origin': EDITOR } })
  })
  return calls
}

async function openOnline(page: Page): Promise<CountCall[]> {
  await serveDist(page)
  const calls = await mockCount(page)
  await page.goto(`${EDITOR}/`)
  await expect(page.getByTestId('screen-start')).toBeVisible()
  return calls
}

test('no count request before a choice, Accept all sends one opening and a reload sends none', async ({ page }) => {
  const calls = await openOnline(page)
  await expect(page.getByTestId('consent-notice')).toBeVisible()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await expect(page.getByTestId('consent-notice')).toBeVisible()
  expect(calls).toEqual([])

  const response = page.waitForResponse((res) => res.url() === COUNT && res.request().method() === 'POST')
  await page.getByTestId('btn-consent-all').click()
  await response
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('fr-editor-visit'))).not.toBeNull()
  expect(await page.evaluate(() => document.cookie)).toContain('fr-consent=all')
  expect(calls).toHaveLength(1)
  expect(calls[0]!.method).toBe('POST')
  expect(calls[0]!.headers['content-type']).toContain('text/plain')
  const body = JSON.parse(calls[0]!.body) as { app: string; use: { lang: string; device: string }; new: boolean }
  expect(body.app).toBe('editor')
  expect(body.use.lang).toBe('en')
  expect(['phone', 'tablet', 'computer']).toContain(body.use.device)
  expect(body.new).toBe(true)

  await page.reload()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(calls).toHaveLength(1)
})

test('Only technical sends nothing and the reload shows no window', async ({ page }) => {
  const calls = await openOnline(page)
  await expect(page.getByTestId('consent-notice')).toBeVisible()
  await page.getByTestId('btn-consent-technical').click()
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(calls).toEqual([])
  expect(await page.evaluate(() => document.cookie)).toContain('fr-consent=technical')
  expect(await page.evaluate(() => localStorage.getItem('fr-editor-visit'))).toBeNull()

  await page.reload()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(calls).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('fr-editor-visit'))).toBeNull()
})

test('Privacy settings opens the window with the state line and returns focus to the key', async ({ page }) => {
  const calls = await openOnline(page)
  await page.getByTestId('btn-consent-technical').click()
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  const settings = page.getByTestId('btn-privacy-settings')
  await expect(settings).toBeVisible()

  await settings.click()
  await expect(page.getByTestId('consent-notice')).toBeVisible()
  await expect(page.getByTestId('consent-state')).toHaveText('Analytics are off.')
  await page.getByTestId('btn-consent-all').click()
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('btn-privacy-settings')
  await expect.poll(() => calls.length).toBe(1)

  await settings.click()
  await expect(page.getByTestId('consent-notice')).toBeVisible()
  await expect(page.getByTestId('consent-state')).toHaveText('Analytics are on.')
})

test('both keys stay inside the viewport at 360x640 and 1200x673', async ({ page }) => {
  await serveDist(page)
  await mockCount(page)
  for (const size of [{ width: 360, height: 640 }, { width: 1200, height: 673 }]) {
    await page.setViewportSize(size)
    await page.goto(`${EDITOR}/`)
    await expect(page.getByTestId('consent-notice')).toBeVisible()
    for (const id of ['btn-consent-technical', 'btn-consent-all']) {
      const box = await page.getByTestId(id).boundingBox()
      expect(box, `${id} at ${size.width}x${size.height}`).not.toBeNull()
      expect(box!.x, `${id} left`).toBeGreaterThanOrEqual(0)
      expect(box!.y, `${id} top`).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width, `${id} right`).toBeLessThanOrEqual(size.width)
      expect(box!.y + box!.height, `${id} bottom`).toBeLessThanOrEqual(size.height)
      expect(box!.height).toBeCloseTo(64, 0)
    }
    const left = await page.getByTestId('btn-consent-technical').boundingBox()
    const right = await page.getByTestId('btn-consent-all').boundingBox()
    expect(left!.width).toBeCloseTo(right!.width, 0)
  }
})

test('on the local host there is no window and no footer key', async ({ page }) => {
  const calls = await mockCount(page)
  await page.goto('/')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.getByTestId('consent-notice')).toHaveCount(0)
  await expect(page.getByTestId('btn-privacy-settings')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(calls).toEqual([])
  expect(await page.evaluate(() => document.cookie)).not.toContain('fr-consent')
})
