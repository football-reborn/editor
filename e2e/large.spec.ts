// The full-size almanac test: skipped unless LARGE_ALMANAC names a folder. It zips the folder, opens it, changes one player's
// one attribute, exports the zip and compares it with the source; it prints the times of opening, the list, the search, saving,
// the check and the export.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { unzipSync, zipSync } from 'fflate'

import { withoutRoot } from '../src/core/read.ts'
import { downloadBytes, expect, test } from './help.ts'

interface SourceFile {
  rel: string
  bytes: Uint8Array
}

function folderFiles(folder: string, prefix = ''): SourceFile[] {
  const out: SourceFile[] = []
  for (const entry of readdirSync(join(folder, prefix), { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...folderFiles(folder, rel))
    else if (rel !== 'build/almanac.sqlite') out.push({ rel, bytes: new Uint8Array(readFileSync(join(folder, rel))) })
  }
  return out
}

test('a full-size almanac changes one attribute and exports only that file and the build', async ({ page }) => {
  const folder = process.env.LARGE_ALMANAC
  if (!folder) {
    test.skip(true, 'set LARGE_ALMANAC to a folder of a full-size almanac')
    return
  }
  test.setTimeout(300_000)

  const files = folderFiles(folder)
  const source = new Map(files.map((file) => [file.rel, file.bytes]))
  const zipped = zipSync(Object.fromEntries(files.map((file) => [file.rel, file.bytes])), { level: 1 })

  const peopleFiles = files.filter((file) => /^people\/.+\.json$/.test(file.rel)).sort((a, b) => a.rel.localeCompare(b.rel))
  let targetId = ''
  let targetName = ''
  let category = ''
  let attribute = ''
  let oldValue = 0
  for (const file of peopleFiles) {
    const doc = JSON.parse(new TextDecoder().decode(file.bytes)) as Record<string, unknown>
    const player = doc.player as Record<string, unknown> | undefined
    const attributes = player?.attributes as Record<string, Record<string, unknown>> | undefined
    if (!attributes) continue
    for (const cat of ['technical', 'physical', 'mental', 'tactical', 'goalkeeping', 'intangibles']) {
      const row = attributes[cat]
      if (!row) continue
      for (const [key, value] of Object.entries(row)) {
        if (typeof value === 'number' && Number.isInteger(value)) {
          targetId = file.rel.slice('people/'.length, -'.json'.length)
          const name = doc.name as { known?: unknown } | undefined
          targetName = typeof name?.known === 'string' ? name.known : targetId
          category = cat
          attribute = key
          oldValue = value
          break
        }
      }
      if (category !== '') break
    }
    if (category !== '') break
  }
  if (targetId === '' || category === '' || attribute === '') throw new Error('the folder holds no player with attributes')
  const newValue = oldValue >= 255 ? 254 : oldValue + 1

  await page.goto('/')
  await page.getByTestId('btn-open-almanac').click()
  await expect(page.getByTestId('screen-open')).toBeVisible()
  const openStart = Date.now()
  await page.getByTestId('input-open-file').setInputFiles({
    name: 'large-almanac.zip', mimeType: 'application/zip', buffer: Buffer.from(zipped),
  })
  await expect(page.getByTestId('screen-almanac')).toBeVisible({ timeout: 120_000 })
  const openMs = Date.now() - openStart
  await expect(page.getByTestId('people-list')).toBeVisible({ timeout: 120_000 })
  const listMs = Date.now() - openStart

  const searchStart = Date.now()
  await page.getByTestId('input-people-search').fill(targetName)
  await expect(page.getByTestId(`person-row-${targetId}`)).toBeVisible({ timeout: 60_000 })
  const searchMs = Date.now() - searchStart

  await page.getByTestId(`person-row-${targetId}`).click()
  await expect(page.getByTestId('person-record')).toBeVisible()
  await page.getByTestId('section-ratings').click()
  const input = page.locator(`input[type="text"][data-pointer="/player/attributes/${category}/${attribute}"]`)
  await expect(input).toBeVisible({ timeout: 60_000 })
  const saveStart = Date.now()
  await input.fill(String(newValue))
  await expect(page.getByTestId('person-state')).toHaveAttribute('data-state', 'saving')
  await expect(page.getByTestId('person-state')).toHaveAttribute('data-state', 'saved', { timeout: 60_000 })
  const saveMs = Date.now() - saveStart

  const checkStart = Date.now()
  await page.getByTestId('tab-check').click()
  await expect(page.getByTestId('check-summary')).toHaveText('The almanac passes.', { timeout: 120_000 })
  const checkMs = Date.now() - checkStart

  await page.getByTestId('tab-export').click()
  await expect(page.getByTestId('btn-export-zip')).toBeEnabled({ timeout: 120_000 })
  const exportStart = Date.now()
  const exported = await downloadBytes(page, async () => { await page.getByTestId('btn-export-zip').click() })
  const exportMs = Date.now() - exportStart

  console.log(`large almanac: opening ${openMs} ms`)
  console.log(`large almanac: people list ready ${listMs} ms`)
  console.log(`large almanac: search ${searchMs} ms`)
  console.log(`large almanac: saving ${saveMs} ms`)
  console.log(`large almanac: check ${checkMs} ms`)
  console.log(`large almanac: export ${exportMs} ms`)

  const entries = withoutRoot(new Map(Object.entries(unzipSync(exported))))
  const changed = new Set<string>()
  for (const rel of new Set([...source.keys(), ...entries.keys()])) {
    const before = source.get(rel)
    const after = entries.get(rel)
    if (!before || !after || Buffer.compare(Buffer.from(before), Buffer.from(after)) !== 0) changed.add(rel)
  }
  expect([...changed].sort()).toEqual([`build/almanac.json`, `people/${targetId}.json`].sort())

  const sourceBuildBytes = source.get('build/almanac.json')
  const exportedBuildBytes = entries.get('build/almanac.json')
  if (!sourceBuildBytes || !exportedBuildBytes) throw new Error('the build file is absent')
  const sourceBuild = JSON.parse(new TextDecoder().decode(sourceBuildBytes)) as Record<string, unknown>
  const exportedBuild = JSON.parse(new TextDecoder().decode(exportedBuildBytes)) as Record<string, unknown>
  expect(exportedBuild.fingerprint).not.toBe(sourceBuild.fingerprint)
  for (const key of new Set([...Object.keys(sourceBuild), ...Object.keys(exportedBuild)])) {
    if (key === 'fingerprint' || key === 'people') continue
    expect(exportedBuild[key], key).toEqual(sourceBuild[key])
  }
  const sourcePeople = sourceBuild.people as Record<string, unknown>
  const exportedPeople = exportedBuild.people as Record<string, unknown>
  expect(Object.keys(exportedPeople).sort()).toEqual(Object.keys(sourcePeople).sort())
  for (const id of Object.keys(sourcePeople)) {
    if (id === targetId) expect(exportedPeople[id]).not.toEqual(sourcePeople[id])
    else expect(exportedPeople[id], id).toEqual(sourcePeople[id])
  }
  const exportedPlayer = (exportedPeople[targetId] as Record<string, unknown>).player as Record<string, unknown>
  const exportedAttributes = exportedPlayer.attributes as Record<string, Record<string, unknown>>
  expect(exportedAttributes[category]?.[attribute]).toBe(newValue)
})
