// The almanacs list and the almanac's harder paths on the desktop: duplicate, rename, delete, reload, a refused record opened
// from the check, the delete dialog's references, unknown fields and extensions, and a download from GitHub.
import { unzipSync } from 'fflate'

import type { Route } from '@playwright/test'

import { buildBytes, repositoryZip } from '../src/core/export.ts'
import { withoutRoot } from '../src/core/read.ts'
import { fixtureContent } from '../test/fixture.ts'
import { corsHeaders, downloadBytes, expect, expectSaved, importZip, rowKey, test } from './help.ts'

const FOLDER = 'made-up-almanac'
const OFFICIAL = 'football-reborn/made-up-legends'

test('duplicate, rename and delete with its dialog', async ({ page }) => {
  const zip = repositoryZip(fixtureContent(), FOLDER)
  await page.goto('/')
  await importZip(page, zip, `${FOLDER}.zip`)
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
  const key = await rowKey(page)

  await page.getByTestId(`btn-duplicate-${key}`).click()
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(2)
  await expect(page.getByText('Made Up Almanac copy', { exact: true })).toBeVisible()

  await page.getByTestId(`btn-rename-${key}`).click()
  await expect(page.getByTestId('sheet-rename-almanac')).toBeVisible()
  await page.getByTestId('rename-almanac-name').fill('Renamed Almanac')
  await page.getByTestId('btn-rename-confirm').click()
  await expect(page.getByTestId('sheet-rename-almanac')).toHaveCount(0)
  await expect(page.getByText('Renamed Almanac', { exact: true })).toBeVisible()

  await page.getByTestId(`btn-delete-${key}`).click()
  const dialog = page.getByTestId('dialog-delete-almanac')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('delete-almanac-text')).toContainText('Renamed Almanac')
  await page.getByTestId('btn-delete-almanac-cancel').click()
  await expect(dialog).toHaveCount(0)

  await page.getByTestId(`btn-delete-${key}`).click()
  await expect(dialog).toBeVisible()
  await page.getByTestId('btn-delete-almanac-confirm').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
  await expect(page.getByText('Made Up Almanac copy', { exact: true })).toBeVisible()
})

test('a reload keeps everything', async ({ page }) => {
  const zip = repositoryZip(fixtureContent(), FOLDER)
  await page.goto('/')
  await importZip(page, zip, `${FOLDER}.zip`)
  await expect(page.getByTestId('people-list')).toBeVisible()
  await page.getByTestId('person-row-arlo-fenn-1990').click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await page.locator('[data-pointer="/name/known"]').fill('Arlo Fenn Kept')
  await expectSaved(page, 'person-state')

  await page.reload()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await expect(page.getByTestId('person-name')).toHaveText('Arlo Fenn Kept')
  await expect(page.locator('[data-pointer="/name/known"]')).toHaveValue('Arlo Fenn Kept')

  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await page.reload()
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
  await expect(page.getByText('Made Up Almanac', { exact: true })).toBeVisible()
})

test('a zip with a refused record opens, the check lists it and its key opens the record at the field', async ({ page }) => {
  const content = fixtureContent()
  const club = content.clubs.get('ashford-vale-1901')
  if (!club) throw new Error('the fixture has no Ashford Vale')
  club.colours = { primary: '#12345' }
  const zip = repositoryZip(content, FOLDER, false)
  await page.goto('/')
  await importZip(page, zip, 'refused.zip')
  await page.getByTestId('tab-check').click()
  await expect(page.getByTestId('check-problems-section')).toBeVisible()
  await expect(page.getByTestId('check-summary')).not.toHaveText('No problems found.')
  const problem = page.getByTestId('check-problem-0')
  await expect(problem).toBeVisible()
  await expect(problem).toHaveAttribute('data-code', 'colour')
  await expect(page.getByTestId('check-problem-0-name')).toHaveText('Ashford Vale')
  await problem.click()
  await expect(page.getByTestId('club-record')).toBeVisible()
  await expect(page.getByTestId('club-record')).toHaveAttribute('data-id', 'ashford-vale-1901')
  await expect.poll(async () => page.evaluate(() => document.activeElement?.getAttribute('data-pointer'))).toBe('/colours/primary')
})

test('an issue in a closed row opens that row and focuses the field', async ({ page }) => {
  const content = fixtureContent()
  const arlo = content.people.get('arlo-fenn-1990')
  if (!arlo) throw new Error('the fixture has no Arlo Fenn')
  arlo.player = { ...(arlo.player as Record<string, unknown>), career: [{ season: 'bad', club: 'ashford-vale-1901', apps: 20 }] }
  const zip = repositoryZip(content, FOLDER, false)
  await page.goto('/')
  await importZip(page, zip, 'bad-career.zip')
  await page.getByTestId('person-row-arlo-fenn-1990').click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await expect(page.getByTestId('person-issues')).toBeVisible()
  const issuesDetails = page.getByTestId('person-issues').locator('details')
  await expect(issuesDetails).toHaveJSProperty('open', false)
  await issuesDetails.locator('summary').click()
  await expect(page.getByTestId('issue-0')).toHaveAttribute('data-issue-pointer', '/player/career/0/season')
  await page.getByTestId('issue-0').click()
  await expect(page.getByTestId('section-career')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('btn-row-open-0')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('btn-row-open-0')).toContainText('bad · Ashford Vale · 20 apps')
  await expect.poll(async () => page.evaluate(() => document.activeElement?.getAttribute('data-pointer'))).toBe('/player/career/0/season')
})

test('a club that a player refers to names that player in its delete dialog', async ({ page }) => {
  const zip = repositoryZip(fixtureContent(), FOLDER)
  await page.goto('/')
  await importZip(page, zip, `${FOLDER}.zip`)
  await page.getByTestId('tab-clubs').click()
  await expect(page.getByTestId('clubs-list')).toBeVisible()
  await page.getByTestId('club-row-ashford-vale-1901').click()
  await expect(page.getByTestId('club-record')).toBeVisible()
  await page.getByTestId('btn-club-delete').click()
  const dialog = page.getByTestId('dialog-delete-club')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('refs-list')).toBeVisible()
  await expect(page.getByTestId('person-link-arlo-fenn-1990')).toHaveText('Arlo Fenn')
  await expect(dialog).toContainText('Arlo Fenn')
  await page.getByTestId('btn-delete-club-cancel').click()
  await expect(dialog).toHaveCount(0)
})

test('unknown fields and extensions of a record survive an edit of another field and an export', async ({ page }) => {
  const content = fixtureContent()
  content.manifest.formatVersion = '1.3'
  const arlo = content.people.get('arlo-fenn-1990')
  if (!arlo) throw new Error('the fixture has no Arlo Fenn')
  arlo.unknownField = { keep: true }
  const extensions = arlo.extensions
  const zip = repositoryZip(content, FOLDER, false)
  await page.goto('/')
  await importZip(page, zip, 'unknown.zip')
  await page.getByTestId('person-row-arlo-fenn-1990').click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await page.locator('[data-pointer="/name/known"]').fill('Arlo Fenn Edited')
  await expectSaved(page, 'person-state')

  await page.getByTestId('tab-export').click()
  await expect(page.getByTestId('btn-export-zip')).toBeEnabled()
  const exported = await downloadBytes(page, async () => { await page.getByTestId('btn-export-zip').click() })
  const entries = withoutRoot(new Map(Object.entries(unzipSync(exported))))
  const record = JSON.parse(new TextDecoder().decode(entries.get('people/arlo-fenn-1990.json'))) as Record<string, unknown>
  expect((record.name as Record<string, unknown>).known).toBe('Arlo Fenn Edited')
  expect(record.unknownField).toEqual({ keep: true })
  expect(record.extensions).toEqual(extensions)
})

test('opens an almanac from GitHub with the api and raw hosts answered by the test', async ({ page }) => {
  const build = buildBytes(fixtureContent())
  const sha = 'a'.repeat(40)
  const api = async (route: Route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders })
    const path = new URL(request.url()).pathname
    if (path === '/search/repositories') {
      return route.fulfill({
        status: 200, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ items: [] }),
      })
    }
    if (path === `/repos/${OFFICIAL}/releases/latest`) {
      return route.fulfill({
        status: 200, contentType: 'application/json', headers: corsHeaders,
        body: JSON.stringify({ tag_name: 'v1.0', name: 'v1.0', draft: false, prerelease: false }),
      })
    }
    if (path === `/repos/${OFFICIAL}/commits/v1.0`) {
      return route.fulfill({ status: 200, contentType: 'text/plain', headers: corsHeaders, body: sha })
    }
    return route.fulfill({
      status: 404, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ message: 'not found' }),
    })
  }
  const raw = async (route: Route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders })
    const path = new URL(request.url()).pathname
    if (path === `/${OFFICIAL}/${sha}/build/almanac.json`) {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: Buffer.from(build) })
    }
    return route.fulfill({ status: 404, contentType: 'text/plain', headers: corsHeaders, body: 'not found' })
  }
  await page.route('https://api.github.com/**', api)
  await page.context().route('https://api.github.com/**', api)
  await page.route('https://raw.githubusercontent.com/**', raw)
  await page.context().route('https://raw.githubusercontent.com/**', raw)

  await page.goto('/')
  await page.getByTestId('btn-open-almanac').click()
  await expect(page.getByTestId('screen-open')).toBeVisible()
  const official = page.getByTestId(`open-repo-${OFFICIAL}`)
  await expect(official).toBeVisible()
  await official.click()
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
  await expect(page.getByTestId('people-list')).toBeVisible()
  await expect(page.getByText('Arlo Fenn', { exact: true })).toBeVisible()
})
