// Accessibility at the phone and desktop sizes: axe over every screen and dialog, the document title and focus after moves, and
// Tab and Escape inside a sheet and a confirm dialog.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Page } from '@playwright/test'

import { repositoryZip } from '../src/core/export.ts'
import { countryName } from '../src/i18n/countries.ts'
import type { Key } from '../src/i18n/en.ts'
import { t } from '../src/i18n/t.ts'
import { CLUB_SECTIONS } from '../src/screens/club/sections.ts'
import { PERSON_SECTIONS } from '../src/screens/person/sections.ts'
import { fixtureContent } from '../test/fixture.ts'
import { expect, importZip, keyFromAddress, test } from './help.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const AXE_FILE = path.join(ROOT, 'node_modules/axe-core/axe.min.js')
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']
const FOLDER = 'made-up-almanac'

let axeSource: Promise<string> | null = null
const loadAxe = (): Promise<string> => (axeSource ??= readFile(AXE_FILE, 'utf8'))

const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 0) < 900

interface AxeNodeResult { target: string[]; html: string; failureSummary?: string }
interface AxeViolation { id: string; impact?: string; help: string; nodes: AxeNodeResult[] }

async function injectAxe(page: Page): Promise<void> {
  await page.evaluate(await loadAxe())
}

/** Runs axe over the page; a target-size node is scrolled to the centre and the rule rerun on it alone. */
async function axeViolations(page: Page): Promise<AxeViolation[]> {
  return page.evaluate(async (tags) => {
    const axe = (window as unknown as {
      axe: {
        run: (context: Document | Element | string, options: unknown) => Promise<{ violations: AxeViolation[] }>
      }
    }).axe
    const result = await axe.run(document, { runOnly: { type: 'tag', values: tags } })
    const out: AxeViolation[] = []
    for (const violation of result.violations) {
      if (violation.id !== 'target-size') {
        out.push(violation)
        continue
      }
      const nodes: AxeNodeResult[] = []
      for (const node of violation.nodes) {
        const selector = node.target[node.target.length - 1]
        const el = selector ? document.querySelector(selector) : null
        if (el) {
          el.scrollIntoView({ block: 'center', inline: 'center' })
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
          const retry = await axe.run(el, { runOnly: { type: 'rule', values: ['target-size'] } })
          if (retry.violations.length === 0) continue
        }
        nodes.push(node)
      }
      if (nodes.length > 0) out.push({ ...violation, nodes })
    }
    return out
  }, TAGS)
}

async function expectNoViolations(page: Page, label: string): Promise<void> {
  const violations = await axeViolations(page)
  expect(violations, `${label}:\n${JSON.stringify(violations, null, 2)}`).toEqual([])
}

async function importFixture(page: Page): Promise<string> {
  const zip = repositoryZip(fixtureContent(), FOLDER)
  await page.goto('/')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await importZip(page, zip, `${FOLDER}.zip`)
  await expect(page.getByTestId('people-list')).toBeVisible()
  return keyFromAddress(page)
}

test('axe finds no violations on every screen and dialog', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await injectAxe(page)
  await expectNoViolations(page, 'start')

  await page.getByTestId('btn-open-almanac').click()
  await expect(page.getByTestId('screen-open')).toBeVisible()
  await expectNoViolations(page, 'open')

  const zip = repositoryZip(fixtureContent(), FOLDER)
  await page.getByTestId('input-open-file').setInputFiles({ name: `${FOLDER}.zip`, mimeType: 'application/zip', buffer: Buffer.from(zip) })
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()

  const ready = {
    people: 'people-list-pane', clubs: 'clubs-list-pane', nations: 'nations-list-pane',
    almanac: 'manifest-screen', check: 'check-summary', export: 'export-screen',
  } as const
  for (const tab of ['people', 'clubs', 'nations', 'almanac', 'check', 'export'] as const) {
    if (tab !== 'people') await page.getByTestId(`tab-${tab}`).click()
    await expect(page.getByTestId(ready[tab])).toBeVisible()
    await expect(page).toHaveTitle(`${t(`tab.${tab}` as Key)} · Made Up Almanac · Football Reborn Editor`)
    if (tab === 'people' && isPhone(page)) {
      await page.getByTestId('btn-people-filters').click()
      const sheet = page.getByTestId('people-filters-sheet')
      if (await sheet.count() > 0) {
        await expect(sheet).toBeVisible()
        await expectNoViolations(page, 'people filters sheet')
        await page.keyboard.press('Escape')
        await expect(sheet).toHaveCount(0)
      } else {
        await expect(page.getByTestId('people-filters-panel')).toBeVisible()
        await expectNoViolations(page, 'people filters')
        await page.getByTestId('btn-people-filters').click()
      }
    }
    await expectNoViolations(page, `tab ${tab}`)
  }

  await page.getByTestId('tab-people').click()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
  await page.getByTestId('person-row-bettina-quill-1985').click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await expect(page.getByTestId('person-name')).toHaveText('Bettina Quill')
  await expect(page).toHaveTitle('Bettina Quill · Made Up Almanac · Football Reborn Editor')
  for (const section of PERSON_SECTIONS) {
    await page.getByTestId(`section-${section.id}`).click()
    await expect(page.getByTestId(`section-${section.id}`)).toHaveAttribute('aria-current', 'page')
    await expectNoViolations(page, `person section ${section.id}`)
  }

  await page.getByTestId('tab-clubs').click()
  await expect(page.getByTestId('clubs-list-pane')).toBeVisible()
  await page.getByTestId('club-row-ashford-vale-1901').click()
  await expect(page.getByTestId('club-record')).toBeVisible()
  await expect(page.getByTestId('club-name')).toHaveText('Ashford Vale')
  await expect(page).toHaveTitle('Ashford Vale · Made Up Almanac · Football Reborn Editor')
  for (const section of CLUB_SECTIONS) {
    await page.getByTestId(`section-${section.id}`).click()
    await expect(page.getByTestId(`section-${section.id}`)).toHaveAttribute('aria-current', 'page')
    await expectNoViolations(page, `club section ${section.id}`)
  }

  await page.getByTestId('tab-nations').click()
  await expect(page.getByTestId('nations-list-pane')).toBeVisible()
  await page.getByTestId('nation-row-ENG').click()
  await expect(page.getByTestId('nation-record')).toBeVisible()
  await expect(page).toHaveTitle(`${countryName('ENG')} · Made Up Almanac · Football Reborn Editor`)
  await expectNoViolations(page, 'nation record')

  await page.getByTestId('tab-people').click()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
  await page.getByTestId('btn-new-person').click()
  await expect(page.getByTestId('sheet-new-person')).toBeVisible()
  await expectNoViolations(page, 'new person dialog')
  await page.getByTestId('btn-new-person-cancel').click()
  await expect(page.getByTestId('sheet-new-person')).toHaveCount(0)

  const key = keyFromAddress(page)
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
  await page.getByTestId(`btn-rename-${key}`).click()
  await expect(page.getByTestId('sheet-rename-almanac')).toBeVisible()
  await expectNoViolations(page, 'rename sheet')
  await page.getByTestId('btn-rename-cancel').click()
  await expect(page.getByTestId('sheet-rename-almanac')).toHaveCount(0)
  await page.getByTestId(`btn-delete-${key}`).click()
  await expect(page.getByTestId('dialog-delete-almanac')).toBeVisible()
  await expectNoViolations(page, 'delete dialog')
  await page.getByTestId('btn-delete-almanac-cancel').click()
  await expect(page.getByTestId('dialog-delete-almanac')).toHaveCount(0)
})

test('the title and the focus follow the screen', async ({ page }) => {
  const phone = isPhone(page)
  await page.goto('/')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page).toHaveTitle('Football Reborn Editor')

  await page.getByTestId('btn-open-almanac').click()
  await expect(page.getByTestId('screen-open')).toBeVisible()
  await expect(page).toHaveTitle('Open a DNA bank · Football Reborn Editor')

  const zip = repositoryZip(fixtureContent(), FOLDER)
  await page.getByTestId('input-open-file').setInputFiles({ name: `${FOLDER}.zip`, mimeType: 'application/zip', buffer: Buffer.from(zip) })
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
  await expect(page).toHaveTitle('People · Made Up Almanac · Football Reborn Editor')

  await page.getByTestId('tab-clubs').click()
  await expect(page.getByTestId('clubs-list-pane')).toBeVisible()
  await expect(page).toHaveTitle('Clubs · Made Up Almanac · Football Reborn Editor')
  await expect(page.locator('main')).toBeFocused()
  await expect(page.getByRole('main', { name: 'Clubs' })).toBeVisible()

  await page.getByTestId('tab-people').click()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
  await page.getByTestId('person-row-bettina-quill-1985').click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await expect(page.getByTestId('person-name')).toHaveText('Bettina Quill')
  await expect(page).toHaveTitle('Bettina Quill · Made Up Almanac · Football Reborn Editor')
  if (phone) {
    await expect(page.locator('[data-person-head]')).toBeFocused()
    await page.getByTestId('btn-back-people').click()
  } else {
    await expect(page.getByTestId('person-row-bettina-quill-1985')).toBeFocused()
    await expect(page.locator('#live')).toHaveText('Bettina Quill')
    await page.evaluate(() => history.back())
  }
  await expect(page.getByTestId('person-record')).toHaveCount(0)
  await expect(page).toHaveTitle('People · Made Up Almanac · Football Reborn Editor')
  await expect(page.locator('[data-row-id="bettina-quill-1985"]')).toBeFocused()
})

test('Tab stays in a sheet and a confirm dialog, and Escape returns the focus', async ({ page }) => {
  await page.goto('/')
  await importZip(page, repositoryZip(fixtureContent(), FOLDER), `${FOLDER}.zip`)
  await expect(page.getByTestId('people-list-pane')).toBeVisible()

  const open = page.getByTestId('btn-new-person')
  await open.click()
  const sheet = page.getByTestId('sheet-new-person')
  await expect(sheet).toBeVisible()
  await expect(sheet).toBeFocused()
  const first = page.getByTestId('new-person-name')
  const last = page.getByTestId('btn-new-person-create')
  await last.focus()
  await page.keyboard.press('Tab')
  await expect(first).toBeFocused()
  await first.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(last).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(open).toBeFocused()

  const key = keyFromAddress(page)
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
  const del = page.getByTestId(`btn-delete-${key}`)
  await del.click()
  const dialog = page.getByTestId('dialog-delete-almanac')
  await expect(dialog).toBeVisible()
  const cancel = page.getByTestId('btn-delete-almanac-cancel')
  const confirm = page.getByTestId('btn-delete-almanac-confirm')
  await confirm.focus()
  await page.keyboard.press('Tab')
  await expect(cancel).toBeFocused()
  await cancel.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(del).toBeFocused()
})
