// Play it on the desktop with the built editor pointing at the game page on 2143: the same bytes as the exported zip's build,
// the received state, a message from another origin ignored, and a refusal message shown as plain text.
import { unzipSync } from 'fflate'

import type { Page } from '@playwright/test'

import { repositoryZip } from '../src/core/export.ts'
import { withoutRoot } from '../src/core/read.ts'
import { fixtureContent } from '../test/fixture.ts'
import { downloadBytes, expect, importZip, test } from './help.ts'

const GAME_URL = 'http://127.0.0.1:2143'

async function setGameMode(page: Page, mode: string, message = ''): Promise<void> {
  const helper = await page.context().newPage()
  await helper.goto(GAME_URL)
  await helper.evaluate(({ mode: chosen, message: text }) => {
    localStorage.setItem('fr-game-mode', chosen)
    if (text === '') localStorage.removeItem('fr-game-message')
    else localStorage.setItem('fr-game-message', text)
  }, { mode, message })
  await helper.close()
}

async function openExport(page: Page): Promise<void> {
  await page.goto('/')
  await importZip(page, repositoryZip(fixtureContent(), 'made-up-almanac'), 'made-up-almanac.zip')
  await page.getByTestId('tab-export').click()
  await expect(page.getByTestId('export-screen')).toBeVisible()
  await expect(page.getByTestId('btn-play')).toBeEnabled()
}

test('Play it delivers the same bytes as the build of the exported zip and shows the game received it', async ({ page }) => {
  await openExport(page)
  const zip = await downloadBytes(page, async () => { await page.getByTestId('btn-export-zip').click() })
  const entries = withoutRoot(new Map(Object.entries(unzipSync(zip))))
  const build = entries.get('build/almanac.json')
  if (!build) throw new Error('the exported zip has no build/almanac.json')

  const popupPromise = page.waitForEvent('popup')
  await page.getByTestId('btn-play').click()
  const popup = await popupPromise
  await expect(page.getByTestId('play-status')).toHaveAttribute('data-state', 'received')
  await expect(page.getByTestId('play-status')).toContainText('The game has it')

  const received = await popup.evaluate(() => {
    const game = (window as unknown as { __game?: { received: { name: string; bytes: number[] } | null } }).__game
    return game?.received ?? null
  })
  expect(received).not.toBeNull()
  expect(received?.name).toBe('Made Up Almanac')
  expect(Buffer.compare(Buffer.from(received!.bytes), Buffer.from(build))).toBe(0)
})

test('a message from another origin is ignored', async ({ page }) => {
  await setGameMode(page, 'silent')
  await openExport(page)
  await page.evaluate(() => {
    const store = window as unknown as {
      open: (url?: string | URL, target?: string, features?: string) => Window | null
      __playPopup: Window | null
    }
    const original = store.open
    store.__playPopup = null
    store.open = (url, target, features) => {
      const opened = original.call(window, url, target, features)
      store.__playPopup = opened
      return opened
    }
  })
  const popupPromise = page.waitForEvent('popup')
  await page.getByTestId('btn-play').click()
  const popup = await popupPromise
  await expect(page.getByTestId('play-status')).toHaveAttribute('data-state', 'sent')

  await page.evaluate(() => {
    const store = window as unknown as { __playPopup: Window | null }
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'fr-almanac-received', v: 1, ok: true },
      origin: 'http://127.0.0.1:9999',
      source: store.__playPopup,
    }))
  })
  await page.waitForTimeout(200)
  await expect(page.getByTestId('play-status')).toHaveAttribute('data-state', 'sent')
  await expect(page.getByTestId('play-status')).not.toContainText('The game has it')
  await popup.close()
})

test('ok:false shows the message as plain text', async ({ page }) => {
  const message = 'Not <b>an</b> almanac & "bad"'
  await setGameMode(page, 'refuse', message)
  await openExport(page)
  const popupPromise = page.waitForEvent('popup')
  await page.getByTestId('btn-play').click()
  const popup = await popupPromise
  await expect(page.getByTestId('play-status')).toHaveAttribute('data-state', 'refused')
  await expect(page.getByTestId('play-message')).toHaveText(message)
  await expect(page.getByTestId('play-message').locator('b')).toHaveCount(0)
  const replies = await popup.evaluate(() => {
    const game = (window as unknown as { __game?: { replies: unknown[] } }).__game
    return game?.replies ?? []
  })
  expect(replies).toHaveLength(1)
})
