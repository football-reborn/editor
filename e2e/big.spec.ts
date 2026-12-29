// A big invented bank of 6,000 people and 600 clubs built in Node: opening, searching, editing, duplicating while the page
// answers, deleting while another page holds the files store, and the cleanup after the transaction is released.
import type { Page } from '@playwright/test'

import { buildBytes } from '../src/core/export.ts'
import { clubId, personId } from '../src/core/ids.ts'
import type { AlmanacContent, Doc } from '../src/core/types.ts'
import {
  CHARGES, COLOURS, COUNTRIES, FAMILY, GIVEN, PARTITIONS, PATTERNS, POSITIONS, RATINGS, clamp,
} from './sample.ts'
import { expect, expectSaved, keyFromAddress, rowKey, test } from './help.ts'

const PEOPLE = 6000
const CLUBS = 600
const CLUB_SUFFIXES = ['Athletic', 'Town', 'United', 'Rovers', 'City', 'FC', 'Albion', 'Wanderers']
const CHANGED_NAME = 'Arden Ashfen Renamed'

/** One of 300 invented family names: the first 20 single, the rest two of the first joined. */
function familyName(index: number): string {
  if (index < FAMILY.length) return FAMILY[index]!
  const first = index % FAMILY.length
  const second = Math.floor(index / FAMILY.length)
  const tail = first === second ? FAMILY[FAMILY.length - 1]! : FAMILY[second]!
  return `${FAMILY[first]!} ${tail}`
}

function personName(index: number): string {
  return `${GIVEN[index % GIVEN.length]!} ${familyName(Math.floor(index / GIVEN.length))}`
}

function clubName(index: number): string {
  const suffix = CLUB_SUFFIXES[Math.floor(index / 75) % CLUB_SUFFIXES.length]!
  return `${familyName(index % 75)} ${suffix}`
}

function bigContent(): { content: AlmanacContent; targetId: string } {
  const clubs = new Map<string, Doc>()
  const clubIds: string[] = []
  const clubTrophies = new Map<string, Doc[]>()
  for (let i = 0; i < CLUBS; i++) {
    const name = clubName(i)
    const founded = 1880 + (i % 121)
    const id = clubId(name, founded, (candidate) => clubs.has(candidate))
    clubIds.push(id)
    const [primary, secondary] = COLOURS[i % COLOURS.length]!
    const pattern = PATTERNS[i % PATTERNS.length]!
    const home: Doc = { shirt: primary, shorts: secondary, socks: primary, trim: secondary }
    if (pattern !== 'plain') {
      home.pattern = pattern
      home.patternColour = secondary
    }
    const era: Doc = { from: 2005, to: 2024, home }
    if (i % 3 === 0) era.away = { shirt: secondary, shorts: primary, socks: secondary }
    const trophies: Doc[] = [{ competition: 'Invitational League', season: String(2010 + (i % 15)) }]
    if (i % 4 === 0) trophies.push({ competition: 'Founders Cup', season: String(2012 + (i % 12)) })
    clubTrophies.set(id, trophies)
    clubs.set(id, {
      name,
      country: COUNTRIES[i % COUNTRIES.length]!,
      founded: String(founded),
      colours: { primary, secondary },
      crest: { partition: PARTITIONS[i % PARTITIONS.length]!, charge: CHARGES[i % CHARGES.length]! },
      kits: [era],
      trophies,
    })
  }

  const people = new Map<string, Doc>()
  const categories = Object.entries(RATINGS)
  let targetId = ''
  for (let i = 0; i < PEOPLE; i++) {
    const name = personName(i)
    const birthYear = 1975 + (i % 25)
    const born = `${birthYear}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`
    const id = personId(name, birthYear, (candidate) => people.has(candidate))
    if (i === 0) targetId = id
    const role = i % 10 === 0 ? 'goalkeeper' : i % 3 === 0 ? 'defender' : i % 3 === 1 ? 'midfielder' : 'forward'
    const positions = POSITIONS[role]!
    const mainPosition = positions[i % positions.length]!
    const mainClub = clubIds[i % clubIds.length]!
    const base = 70 + ((i * 29) % 150)
    const attributes: Doc = {}
    for (let c = 0; c < categories.length; c++) {
      const [category, keys] = categories[c]!
      const row: Doc = {}
      for (let a = 0; a < keys.length; a++) {
        let value = base + ((c * 13 + a * 7 + i * 5) % 60) - 30
        if (category === 'goalkeeping') value = role === 'goalkeeper' ? value + 35 : 5 + ((i + a) % 25)
        row[keys[a]!] = clamp(value)
      }
      attributes[category] = row
    }
    const career: Doc[] = []
    const careerRows = 1 + (i % 3)
    for (let j = 0; j < careerRows; j++) {
      const start = 2014 + ((i + j) % 9)
      const row: Doc = {
        season: `${start}/${String((start + 1) % 100).padStart(2, '0')}`,
        club: j === 0 ? mainClub : clubIds[(i + j) % clubIds.length]!,
        apps: 10 + ((i * 3 + j * 7) % 30),
      }
      if (role === 'goalkeeper') row.conceded = 10 + ((i * 5 + j * 9) % 40)
      else row.goals = (i * 5 + j * 11) % 20
      career.push(row)
    }
    const honours: Doc[] = []
    const honourRows = 1 + (i % 2)
    for (let j = 0; j < honourRows; j++) {
      const team = j === 0 ? mainClub : clubIds[(i + j) % clubIds.length]!
      const trophy = clubTrophies.get(team)![0]!
      honours.push({ team, competition: trophy.competition, season: trophy.season })
    }
    people.set(id, {
      name: { known: name },
      born,
      nationality: COUNTRIES[i % COUNTRIES.length]!,
      player: {
        role,
        mainPosition,
        foot: i % 3 === 0 ? 'left' : i % 5 === 0 ? 'both' : 'right',
        stature: clamp(80 + ((i * 23) % 160)),
        primeYear: Math.max(birthYear + 14, Math.min(2024, birthYear + 27)),
        mainClub,
        attributes,
        playingStyle: i % 2 === 0 ? 'Direct and quick between the lines.' : 'Patient in build-up and strong in the air.',
        careerSummary: 'A steady rise through the divisions of the big league.',
        career,
        honours,
      },
    })
  }
  if (targetId === '') throw new Error('the big bank has no target person')

  const manifest: Doc = {
    formatVersion: '1.2',
    kind: 'almanac',
    name: 'Big Almanac',
    description: 'An invented almanac of six thousand people and six hundred clubs.',
    year: 2024,
    license: 'CC0-1.0',
    authors: ['Test Author'],
    language: 'en',
  }
  const extras = new Map<string, Uint8Array>([
    ['README.md', new TextEncoder().encode('# Big Almanac\n\nAn invented almanac for the big test.\n')],
  ])
  return { content: { manifest, people, clubs, nations: new Map(), extras }, targetId }
}

/** Holds a readonly transaction over the files store open in another page until its window flag is set. */
async function holdFiles(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(async () => {
    const win = window as unknown as { __releaseFiles?: boolean; __holdingFiles?: boolean }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('almanac-editor')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction(['files'], 'readonly')
    const store = tx.objectStore('files')
    const keep = (): void => {
      if (win.__releaseFiles === true) return
      const request = store.get(['hold', 'files', 'open'])
      request.onsuccess = () => { keep() }
      request.onerror = () => { keep() }
    }
    keep()
    win.__holdingFiles = true
  })
}

/** How many keys of one almanac remain in each store. */
async function countKeys(page: Page, key: string): Promise<{ files: number; heads: number; extras: number; almanacs: number }> {
  return page.evaluate(async (almanacKey) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('almanac-editor')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const tx = db.transaction(['files', 'heads', 'extras', 'almanacs'], 'readonly')
      const range = IDBKeyRange.bound([almanacKey], [almanacKey, []])
      const count = (storeName: string, query: IDBValidKey | IDBKeyRange): Promise<number> => new Promise((resolve, reject) => {
        const request = tx.objectStore(storeName).count(query)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const [files, heads, extras, almanacs] = await Promise.all([
        count('files', range),
        count('heads', range),
        count('extras', range),
        count('almanacs', almanacKey),
      ])
      return { files, heads, extras, almanacs }
    } finally {
      db.close()
    }
  }, key)
}

test('a big bank opens, edits, duplicates while answering, deletes under a held files transaction and cleans up', async ({ page }) => {
  const { content, targetId } = bigContent()
  const build = buildBytes(content)
  const targetName = personName(0)

  await page.goto('/')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await page.getByTestId('btn-open-almanac').click()
  await expect(page.getByTestId('screen-open')).toBeVisible()
  await page.getByTestId('input-open-file').setInputFiles({
    name: 'big-almanac.json', mimeType: 'application/json', buffer: Buffer.from(build),
  })
  await expect(page.getByTestId('open-busy')).toBeVisible()
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
  await expect(page.getByTestId('people-count')).toHaveAttribute('data-total', String(PEOPLE))
  const originalKey = keyFromAddress(page)

  await page.getByTestId('input-people-search').fill(targetName)
  await expect(page.getByTestId(`person-row-${targetId}`)).toBeVisible()
  await page.getByTestId(`person-row-${targetId}`).click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await page.locator('[data-pointer="/name/known"]').fill(CHANGED_NAME)
  await expectSaved(page, 'person-state')
  const backPeople = page.getByTestId('btn-back-people')
  if (await backPeople.isVisible()) await backPeople.click()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()

  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.locator('[data-testid^="almanac-row-"]')).toHaveCount(1)
  expect(await rowKey(page)).toBe(originalKey)

  await page.getByTestId(`btn-duplicate-${originalKey}`).click()
  const progress = page.getByTestId('duplicate-progress')
  await expect(progress).toHaveText(/^Copying [\d,]+ of 6,600$/)
  await expect(page.getByTestId(`btn-delete-${originalKey}`)).toBeDisabled()
  await expect(page.getByTestId(`btn-duplicate-${originalKey}`)).toBeDisabled()
  await expect(page.getByTestId(`btn-rename-${originalKey}`)).toBeDisabled()
  await page.getByTestId('btn-new-almanac').click()
  await expect(page.getByTestId('sheet-new-almanac')).toBeVisible()
  await expect(progress).toBeVisible()
  await page.getByTestId('btn-new-cancel').click()
  await expect(page.getByTestId('sheet-new-almanac')).toHaveCount(0)
  await expect(progress).toBeVisible()

  const rows = page.locator('[data-testid^="almanac-row-"]')
  await expect(rows).toHaveCount(2)
  await expect(page.getByText('Big Almanac copy', { exact: true })).toBeVisible()
  await expect(page.getByTestId('almanac-counts')).toHaveText(['6,000 people · 600 clubs', '6,000 people · 600 clubs'])
  const keys = await rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.slice('almanac-row-'.length)))
  const copyKey = keys.find((key) => key !== originalKey)
  if (!copyKey) throw new Error('the duplicated bank has no key')

  const blocker = await page.context().newPage()
  await holdFiles(blocker)
  await expect.poll(async () => blocker.evaluate(() => (window as unknown as { __holdingFiles?: boolean }).__holdingFiles)).toBe(true)

  const dialog = page.getByTestId('dialog-delete-almanac')
  await page.getByTestId(`btn-delete-${copyKey}`).click()
  await expect(dialog).toBeVisible()
  await page.getByTestId('btn-delete-almanac-confirm').click()
  await expect(dialog).toHaveCount(0, { timeout: 3000 })
  await expect(page.getByTestId(`almanac-row-${copyKey}`)).toHaveCount(0, { timeout: 3000 })

  await blocker.evaluate(() => { (window as unknown as { __releaseFiles?: boolean }).__releaseFiles = true })
  await expect.poll(async () => countKeys(page, copyKey)).toEqual({ files: 0, heads: 0, extras: 0, almanacs: 0 })
  await expect(page.getByTestId(`almanac-row-${originalKey}`).getByTestId('almanac-counts')).toHaveText('6,000 people · 600 clubs')
  await blocker.close()

  await page.reload()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toHaveAttribute('data-testid', `almanac-row-${originalKey}`)
  await page.getByTestId(`btn-open-${originalKey}`).click()
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
  await expect(page.getByTestId('people-list-pane')).toBeVisible()
  await expect(page.getByTestId('people-count')).toHaveAttribute('data-total', String(PEOPLE))
  await page.getByTestId('input-people-search').fill(CHANGED_NAME)
  await expect(page.getByTestId(`person-row-${targetId}`)).toBeVisible()
  await expect(page.getByTestId(`person-row-${targetId}`)).toContainText(CHANGED_NAME)

  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(rows).toHaveCount(1)
  await page.getByTestId(`btn-delete-${originalKey}`).click()
  await expect(dialog).toBeVisible()
  await page.getByTestId('btn-delete-almanac-confirm').click()
  await expect(dialog).toHaveCount(0)
  await expect(rows).toHaveCount(0)
})
