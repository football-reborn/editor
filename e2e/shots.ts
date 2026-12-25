// Saves the editor's screenshots at the three sizes from an invented almanac: the list of almanacs, a player, a club, the check
// with its one refused value, and the export after that value is corrected. Run by npm run shots -- <folder>.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

import { repositoryZip } from '../src/core/export.ts'
import { sampleContent, SAMPLE_BAD_CLUB_ID, SAMPLE_CLUB_ID, SAMPLE_PLAYER_ID } from './sample.ts'

const SIZES: readonly [number, number][] = [[360, 780], [1280, 800], [1440, 900]]
const BASE = 'http://127.0.0.1:2142'

async function main(): Promise<void> {
  const folder = process.argv[2]
  if (!folder) {
    console.error('usage: npm run shots -- <folder>')
    process.exitCode = 1
    return
  }
  mkdirSync(folder, { recursive: true })
  const server = await preview({ preview: { host: '127.0.0.1', port: 2142, strictPort: true } })
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await page.goto(BASE)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await page.evaluate(async () => { await document.fonts.ready })

    const sample = sampleContent()
    const zip = repositoryZip(sample, 'sample-almanac', false)
    await page.getByTestId('btn-open-almanac').click()
    await expect(page.getByTestId('screen-open')).toBeVisible()
    await page.getByTestId('input-open-file').setInputFiles({
      name: 'sample-almanac.zip', mimeType: 'application/zip', buffer: Buffer.from(zip),
    })
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('people-list-pane')).toBeVisible()
    const match = /#\/a\/([^/]+)\//.exec(page.url())
    if (!match) throw new Error('the sample almanac did not open')
    const key = decodeURIComponent(match[1]!)

    await page.getByTestId('btn-back').click()
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
    await page.locator('button[data-testid^="btn-duplicate-"]').click()
    await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(2)

    for (const [width, height] of SIZES) {
      const prefix = `${width}x${height}`
      await page.setViewportSize({ width, height })

      await page.goto(`${BASE}/#/`)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(2)
      await page.screenshot({ path: join(folder, `${prefix}-almanacs.png`) })

      await page.goto(`${BASE}/#/a/${encodeURIComponent(key)}/people/${encodeURIComponent(SAMPLE_PLAYER_ID)}`)
      await expect(page.getByTestId('person-record')).toBeVisible()
      await page.getByTestId('section-player').click()
      await expect(page.getByTestId('section-player')).toHaveAttribute('aria-current', 'page')
      await page.screenshot({ path: join(folder, `${prefix}-player.png`) })

      await page.goto(`${BASE}/#/a/${encodeURIComponent(key)}/clubs/${encodeURIComponent(SAMPLE_CLUB_ID)}`)
      await expect(page.getByTestId('club-record')).toBeVisible()
      await page.screenshot({ path: join(folder, `${prefix}-club.png`) })

      await page.goto(`${BASE}/#/a/${encodeURIComponent(key)}/check`)
      await expect(page.getByTestId('check-problems-section')).toBeVisible()
      await expect(page.getByTestId('check-problem-0')).toBeVisible()
      await page.screenshot({ path: join(folder, `${prefix}-check.png`) })
    }

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${BASE}/#/a/${encodeURIComponent(key)}/clubs/${encodeURIComponent(SAMPLE_BAD_CLUB_ID)}`)
    await expect(page.getByTestId('club-record')).toBeVisible()
    const primary = page.locator('input[type="text"][data-pointer="/colours/primary"]')
    await primary.fill('#8f1d2c')
    await expect(page.getByTestId('club-state')).toHaveAttribute('data-state', 'saving')
    await expect(page.getByTestId('club-state')).toHaveAttribute('data-state', 'saved')

    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await page.goto(`${BASE}/#/a/${encodeURIComponent(key)}/export`)
      await expect(page.getByTestId('export-screen')).toBeVisible()
      await expect(page.getByTestId('btn-export-zip')).toBeEnabled()
      await expect(page.getByTestId('export-problems')).toHaveCount(0)
      await page.screenshot({ path: join(folder, `${width}x${height}-export.png`) })
    }
  } finally {
    await browser.close()
    await server.close()
  }
}

await main()
