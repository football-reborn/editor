// The shelf page's browser tests at the real addresses through the test's own proxy: the game lists and opens the almanacs
// kept in the editor without changing them, a fresh browser has no database, other frames and windows are refused, and only
// the game may frame the shelf page.
import { readFile } from 'node:fs/promises'

import { unzipSync } from 'fflate'

import { expect, test as base, type Browser, type BrowserContext, type Frame, type Page } from '@playwright/test'

import { repositoryZip } from '../src/core/export.ts'
import { withoutRoot } from '../src/core/read.ts'
import { fixtureContent } from '../test/fixture.ts'
import { corsHeaders, importZip, keyFromAddress } from './help.ts'
import { startHosts, type HostHandler, type Hosts } from './hosts.ts'

const EDITOR = 'https://editor.footballreborn.com'
const PLAY = 'https://play.footballreborn.com'
const OTHER = 'https://other.footballreborn.com'
const ELSEWHERE = 'https://elsewhere.example.org'
const FOLDER = 'made-up-almanac'
const WATCHED = ['footballreborn.com', 'github.com', 'githubusercontent.com']

interface FrameWindow {
  ask(message: unknown, transfer?: Transferable | Transferable[]): boolean
  heard: { origin: string; data: Record<string, unknown> }[]
  loaded: boolean
}

interface WorkerFixtures {
  hosts: Hosts
}

const test = base.extend<{}, WorkerFixtures>({
  hosts: [async ({}, use) => {
    const html = await readFile(new URL('./shelf-frame.html', import.meta.url), 'utf8')
    const serveFrame: HostHandler = (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      response.end(html)
    }
    const serveGitHubApi: HostHandler = (request, response) => {
      if (request.method === 'OPTIONS') {
        response.writeHead(204, corsHeaders)
        response.end()
        return
      }
      if ((request.url ?? '').includes('/search/repositories')) {
        response.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ items: [] }))
        return
      }
      response.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ message: 'not found' }))
    }
    const serveGitHubRaw: HostHandler = (request, response) => {
      if (request.method === 'OPTIONS') {
        response.writeHead(204, corsHeaders)
        response.end()
        return
      }
      response.writeHead(404, { ...corsHeaders, 'Content-Type': 'text/plain' })
      response.end('not found')
    }
    const hosts = await startHosts({
      'editor.footballreborn.com': 2144,
      'play.footballreborn.com': serveFrame,
      'other.footballreborn.com': serveFrame,
      'elsewhere.example.org': serveFrame,
      'api.github.com': serveGitHubApi,
      'raw.githubusercontent.com': serveGitHubRaw,
    })
    await use(hosts)
    await hosts.close()
  }, { scope: 'worker' }],
})

function openContext(browser: Browser, hosts: Hosts): Promise<BrowserContext> {
  return browser.newContext({ proxy: { server: hosts.proxy }, ignoreHTTPSErrors: true })
}

function expectNoRefused(hosts: Hosts): void {
  const bad = hosts.refused.filter((name) => WATCHED.some((suffix) => name === suffix || name.endsWith(`.${suffix}`)))
  expect(bad, `the proxy refused ${bad.join(', ')}`).toEqual([])
}

async function frameOf(page: Page): Promise<Frame> {
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const frame = page.frames().find((candidate) => candidate !== page.mainFrame())
    if (frame) return frame
    await page.waitForTimeout(50)
  }
  throw new Error('the stand-in frame never appeared')
}

async function waitForFrame(page: Page, match: (url: string) => boolean, timeout = 10_000): Promise<Frame> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const frame = page.frames().find((candidate) => candidate !== page.mainFrame() && match(candidate.url()))
    if (frame) return frame
    await page.waitForTimeout(50)
  }
  throw new Error(`no frame matched: ${page.frames().map((frame) => frame.url()).join(', ')}`)
}

async function waitLoaded(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as FrameWindow).loaded === true)
}

async function ask(page: Page, message: unknown): Promise<boolean> {
  return page.evaluate((value) => (window as unknown as FrameWindow).ask(value), message)
}

async function heardOf(page: Page): Promise<{ origin: string; data: Record<string, unknown> }[]> {
  return page.evaluate(() => (window as unknown as FrameWindow).heard)
}

async function askFor(
  page: Page,
  message: { id: number } & Record<string, unknown>,
  timeout = 15_000,
): Promise<{ origin: string; data: Record<string, unknown> }> {
  const posted = await ask(page, message)
  if (!posted) throw new Error('the stand-in has no frame to ask')
  await page.waitForFunction(
    (id) => (window as unknown as FrameWindow).heard.some((entry) => entry.data && entry.data.id === id),
    message.id,
    { timeout },
  )
  const heard = await heardOf(page)
  const entry = heard.find((item) => item.data && item.data.id === message.id)
  if (!entry) throw new Error(`no answer for message ${message.id}`)
  return entry
}

async function readAlmanacs(page: Page): Promise<unknown[]> {
  return page.evaluate(() => new Promise<unknown[]>((resolve, reject) => {
    const open = indexedDB.open('almanac-editor')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const request = db.transaction('almanacs', 'readonly').objectStore('almanacs').getAll()
      request.onerror = () => { db.close(); reject(request.error) }
      request.onsuccess = () => { db.close(); resolve(request.result) }
    }
  }))
}

async function scriptIn(frame: Frame, timeout = 3000): Promise<string | null> {
  const evaluation = frame.evaluate(() => {
    const found = document.querySelector('script')
    return found === null ? null : found.getAttribute('src') ?? 'inline'
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<'expired'>((resolve) => { timer = setTimeout(() => resolve('expired'), timeout) })
  try {
    const result = await Promise.race([evaluation, expired])
    return result === 'expired' ? null : result
  } catch {
    return null
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    evaluation.catch(() => {})
  }
}

async function expectRefused(page: Page, url: string, consoleMessages: string[], failed: string[]): Promise<void> {
  consoleMessages.length = 0
  failed.length = 0
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => (window as unknown as FrameWindow).loaded === true, undefined, { timeout: 3000 }).catch(() => {})
  const frame = await frameOf(page)
  await ask(page, { type: 'fr-shelf-list', v: 1, id: 1 })
  await page.waitForTimeout(2000)
  const heard = await heardOf(page)
  expect(heard, `${url} was answered`).toEqual([])
  const script = await scriptIn(frame)
  expect(script, `${url} holds a script`).toBeNull()
  const frameUrl = frame.url()
  const refused = consoleMessages.some((text) => /frame-ancestors|Refused to frame|Content Security Policy/i.test(text))
    || frameUrl.startsWith('chrome-error:')
    || frameUrl === 'about:blank'
    || failed.length > 0
  expect(refused, `no refusal seen at ${url}: console=${JSON.stringify(consoleMessages)} frame=${frameUrl} failed=${JSON.stringify(failed)}`).toBe(true)
}

async function watchRefusals(page: Page): Promise<{ consoleMessages: string[]; failed: string[] }> {
  const consoleMessages: string[] = []
  const failed: string[] = []
  page.on('console', (message) => { consoleMessages.push(message.text()) })
  page.on('requestfailed', (request) => { failed.push(request.url()) })
  return { consoleMessages, failed }
}

test("the game's page lists and opens the almanacs kept in the editor", async ({ browser, browserName, hosts }) => {
  const context = await openContext(browser, hosts)
  try {
    const editor = await context.newPage()
    const startedAt = Date.now()
    await editor.goto(`${EDITOR}/`)
    await editor.getByTestId('switch-consent-analytics').click()
    await editor.getByTestId('btn-consent-accept').click()
    await importZip(editor, repositoryZip(fixtureContent(), FOLDER), `${FOLDER}.zip`)
    const key = keyFromAddress(editor)
    await editor.getByTestId('btn-back').click()
    await expect(editor.getByTestId('screen-start')).toBeVisible()
    const rows = editor.locator('[data-testid^="almanac-row-"]')
    await expect(rows).toHaveCount(1)
    const rowBefore = { id: await rows.first().getAttribute('data-testid'), text: await rows.first().innerText() }
    const before = await readAlmanacs(editor)
    expect(before).toHaveLength(1)
    const record = before[0] as { key: string; changedAt: number; exported: unknown }
    expect(record.key).toBe(key)
    expect(record.exported).toBeNull()

    const game = await context.newPage()
    await game.goto(`${PLAY}/`, { waitUntil: 'domcontentloaded' })
    await waitLoaded(game)

    const listed = await askFor(game, { type: 'fr-shelf-list', v: 1, id: 1 })
    expect(listed.origin).toBe(EDITOR)
    if (browserName === 'webkit') {
      // WebKit keeps a framed page's IndexedDB apart for each top address, the same site's included: the shelf finds no almanac there.
      expect(listed.data).toEqual({ type: 'fr-shelf', v: 1, id: 1, almanacs: [] })
      expect(await readAlmanacs(editor)).toEqual(before)
      return
    }
    expect(listed.data).toEqual({
      type: 'fr-shelf',
      v: 1,
      id: 1,
      almanacs: [{
        key,
        name: 'Made Up Almanac',
        changedAt: record.changedAt,
        people: 4,
        clubs: 3,
        nations: 1,
      }],
    })
    expect(record.changedAt).toBeGreaterThanOrEqual(startedAt)
    expect(record.changedAt).toBeLessThanOrEqual(Date.now())

    const zip = repositoryZip(fixtureContent(), FOLDER)
    const entries = withoutRoot(new Map(Object.entries(unzipSync(zip))))
    const build = entries.get('build/almanac.json')
    if (!build) throw new Error('the exported zip has no build/almanac.json')
    const opened = await askFor(game, { type: 'fr-shelf-open', v: 1, id: 2, key })
    expect(opened.origin).toBe(EDITOR)
    expect(opened.data.type).toBe('fr-shelf-almanac')
    expect(opened.data.id).toBe(2)
    expect(opened.data.name).toBe('Made Up Almanac')
    expect(Buffer.compare(Buffer.from(opened.data.bytes as number[]), Buffer.from(build))).toBe(0)

    const gone = await askFor(game, { type: 'fr-shelf-open', v: 1, id: 3, key: 'missing-key' })
    expect(gone.data).toEqual({ type: 'fr-shelf-almanac', v: 1, id: 3, error: 'gone' })

    const count = (await heardOf(game)).length
    await ask(game, { type: 'fr-shelf-list', v: 1 })
    await ask(game, { type: 'fr-shelf-list', v: 2, id: 99 })
    await ask(game, { type: 'fr-shelf-open', v: 1, id: 100, key: '' })
    await game.waitForTimeout(500)
    expect((await heardOf(game)).length).toBe(count)

    await editor.reload()
    await expect(editor.getByTestId('screen-start')).toBeVisible()
    await expect(rows).toHaveCount(1)
    const rowAfter = { id: await rows.first().getAttribute('data-testid'), text: await rows.first().innerText() }
    expect(rowAfter).toEqual(rowBefore)
    const after = await readAlmanacs(editor)
    expect(after).toEqual(before)
  } finally {
    await context.close()
  }
  expectNoRefused(hosts)
})

test('a browser with no almanac gets an empty list and no database', async ({ browser, hosts }) => {
  const context = await openContext(browser, hosts)
  try {
    const page = await context.newPage()
    await page.goto(`${PLAY}/`, { waitUntil: 'domcontentloaded' })
    await waitLoaded(page)
    const frame = await frameOf(page)
    const reply = await askFor(page, { type: 'fr-shelf-list', v: 1, id: 1 })
    expect(reply.origin).toBe(EDITOR)
    expect(reply.data).toEqual({ type: 'fr-shelf', v: 1, id: 1, almanacs: [] })
    const databases = await frame.evaluate(() => indexedDB.databases())
    expect(databases).toEqual([])
  } finally {
    await context.close()
  }
  expectNoRefused(hosts)
})

test('a page at another address cannot frame it', async ({ browser, hosts }) => {
  const context = await openContext(browser, hosts)
  try {
    const page = await context.newPage()
    const { consoleMessages, failed } = await watchRefusals(page)
    for (const origin of [OTHER, ELSEWHERE]) await expectRefused(page, `${origin}/`, consoleMessages, failed)
  } finally {
    await context.close()
  }
  expectNoRefused(hosts)
})

test('every other page refuses to be framed by the game', async ({ browser, hosts }) => {
  const context = await openContext(browser, hosts)
  try {
    const page = await context.newPage()
    const { consoleMessages, failed } = await watchRefusals(page)
    for (const pathname of ['/', '/index.html', '/licences', '/licences.html']) {
      await expectRefused(page, `${PLAY}/?frame=${encodeURIComponent(`${EDITOR}${pathname}`)}`, consoleMessages, failed)
    }
  } finally {
    await context.close()
  }
  for (const pathname of ['/', '/index.html', '/licences', '/licences.html']) {
    const response = await fetch(`http://127.0.0.1:2144${pathname}`)
    const csp = response.headers.get('content-security-policy') ?? ''
    expect(csp, pathname).toContain("frame-ancestors 'none'")
    expect(csp.match(/frame-ancestors/g)?.length, pathname).toBe(1)
  }
  for (const pathname of ['/shelf', '/shelf.html']) {
    const response = await fetch(`http://127.0.0.1:2144${pathname}`)
    const csp = response.headers.get('content-security-policy') ?? ''
    expect(csp, pathname).toContain('frame-ancestors https://play.footballreborn.com')
    expect(csp.match(/frame-ancestors/g)?.length, pathname).toBe(1)
  }
  expectNoRefused(hosts)
})

test('a message from a window other than the parent is not answered', async ({ browser, hosts }) => {
  const context = await openContext(browser, hosts)
  try {
    const page = await context.newPage()
    await page.goto(`${PLAY}/`, { waitUntil: 'domcontentloaded' })
    await waitLoaded(page)
    // a second frame of another origin, and one of the game's own origin
    for (const [origin, id] of [[OTHER, 10], [PLAY, 11]] as const) {
      await page.evaluate((src) => {
        const second = document.createElement('iframe')
        second.src = src
        document.body.appendChild(second)
      }, `${origin}/?frame=about:blank`)
      const other = await waitForFrame(page, (url) => url.startsWith(`${origin}/?frame=`))
      await other.waitForLoadState('load')
      await other.evaluate((asked) => {
        parent.frames[0]!.postMessage({ type: 'fr-shelf-list', v: 1, id: asked }, 'https://editor.footballreborn.com')
      }, id)
    }
    const shelf = await waitForFrame(page, (url) => url.startsWith(`${EDITOR}/shelf`))
    await shelf.evaluate(() => {
      window.postMessage({ type: 'fr-shelf-list', v: 1, id: 12 }, '*')
    })
    await page.waitForTimeout(1000)
    expect(await heardOf(page)).toEqual([])
    // the parent itself is answered
    await askFor(page, { type: 'fr-shelf-list', v: 1, id: 13 })
  } finally {
    await context.close()
  }
  expectNoRefused(hosts)
})
