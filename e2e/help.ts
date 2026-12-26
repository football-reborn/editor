// The browser tests' fixture and shared steps: a test fails on a console error, a page error, a CSP violation or a request to a
// host other than the page's own; GitHub's hosts and the website are allowed, GitHub's api and raw hosts are answered by
// page.route, and tests may route them again.
import { readFile } from 'node:fs/promises'

import { expect, test as base, type Download, type Page } from '@playwright/test'

const GITHUB_API = 'https://api.github.com/**'
const GITHUB_RAW = 'https://raw.githubusercontent.com/**'
const GITHUB_HOSTS = new Set(['api.github.com', 'raw.githubusercontent.com', 'github.com', 'www.footballreborn.com'])
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
}

export interface BrowserFaults {
  consoleErrors: string[]
  pageErrors: string[]
  cspViolations: string[]
  foreignRequests: string[]
}

export const test = base.extend<{ faults: BrowserFaults }>({
  faults: [async ({ page, baseURL }, use) => {
    const faults: BrowserFaults = { consoleErrors: [], pageErrors: [], cspViolations: [], foreignRequests: [] }
    const ownHost = new URL(baseURL ?? 'http://127.0.0.1:2142').host
    page.on('console', (message) => {
      if (message.type() === 'error') faults.consoleErrors.push(message.text())
    })
    page.on('pageerror', (error) => { faults.pageErrors.push(error.message) })
    page.on('request', (request) => {
      const url = request.url()
      if (!/^https?:/i.test(url)) return
      const host = new URL(url).host
      if (host === ownHost || GITHUB_HOSTS.has(host)) return
      faults.foreignRequests.push(url)
    })
    await page.addInitScript(() => {
      const list: string[] = []
      ;(window as unknown as { __cspViolations: string[] }).__cspViolations = list
      window.addEventListener('securitypolicyviolation', (event) => {
        list.push(`${event.effectiveDirective || event.violatedDirective}: ${event.blockedURI}`)
      })
    })
    await page.route(GITHUB_API, async (route) => {
      const request = route.request()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      if (request.url().includes('/search/repositories')) {
        return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ items: [] }) })
      }
      return route.fulfill({ status: 404, contentType: 'application/json', headers: CORS, body: JSON.stringify({ message: 'not found' }) })
    })
    await page.route(GITHUB_RAW, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      return route.fulfill({ status: 404, contentType: 'text/plain', headers: CORS, body: 'not found' })
    })
    await use(faults)
    let csp: string[] = []
    try {
      csp = await page.evaluate(() => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [])
    } catch {
      // the page is already closed
    }
    faults.cspViolations.push(...csp)
    const all = [
      ...faults.consoleErrors.map((text) => `console: ${text}`),
      ...faults.pageErrors.map((text) => `pageerror: ${text}`),
      ...faults.cspViolations.map((text) => `csp: ${text}`),
      ...faults.foreignRequests.map((text) => `request: ${text}`),
    ]
    if (all.length > 0) throw new Error(`browser faults:\n${all.join('\n')}`)
  }, { auto: true }],
})

export { expect }

export const corsHeaders = CORS

/** The page does not scroll sideways: its root's content is no wider than its viewport. */
export async function expectNoSideScroll(page: Page): Promise<void> {
  const size = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyWidth: document.body.scrollWidth,
  }))
  expect(size.scrollWidth, `the page scrolls sideways: ${size.scrollWidth} > ${size.clientWidth}`).toBeLessThanOrEqual(size.clientWidth + 1)
  expect(size.bodyWidth, `the body scrolls sideways: ${size.bodyWidth} > ${size.clientWidth}`).toBeLessThanOrEqual(size.clientWidth + 1)
}

/** Waits for a download started by `trigger` and returns its bytes. */
export async function downloadBytes(page: Page, trigger: () => Promise<void>): Promise<Uint8Array> {
  let download: Download | null = null
  const [event] = await Promise.all([
    page.waitForEvent('download'),
    trigger().then(() => undefined),
  ])
  download = event
  const path = await download.path()
  if (path === null) throw new Error(`the download ${download.suggestedFilename()} has no path`)
  return new Uint8Array(await readFile(path))
}

/** Opens a zip file from the Start screen and waits for its people list. */
export async function importZip(page: Page, bytes: Uint8Array, name: string): Promise<void> {
  await page.getByTestId('btn-open-almanac').click()
  await expect(page.getByTestId('screen-open')).toBeVisible()
  await page.getByTestId('input-open-file').setInputFiles({ name, mimeType: 'application/zip', buffer: Buffer.from(bytes) })
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
}

/** The key of the almanac at the current address. */
export function keyFromAddress(page: Page): string {
  const match = /#\/a\/([^/]+)\//.exec(page.url())
  if (!match) throw new Error(`the address names no almanac: ${page.url()}`)
  return decodeURIComponent(match[1]!)
}

/** The key of a Start row. */
export async function rowKey(page: Page, index = 0): Promise<string> {
  const id = await page.locator('[data-testid^="almanac-row-"]').nth(index).getAttribute('data-testid')
  if (!id) throw new Error('the almanac row has no test id')
  return id.slice('almanac-row-'.length)
}

/** Waits for a record's draft to show saving and then saved. */
export async function expectSaved(page: Page, testId: string): Promise<void> {
  await expect(page.getByTestId(testId)).toHaveAttribute('data-state', 'saving')
  await expect(page.getByTestId(testId)).toHaveAttribute('data-state', 'saved')
}
