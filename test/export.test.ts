import test from 'node:test'
import assert from 'node:assert/strict'

import { buildBytes, checkContent, repositoryFiles, repositoryZip, toFiles, zipName } from '../src/core/export.ts'
import { builtText, canonicalFiles, versionFor, type AlmanacFiles } from '../src/core/format.ts'
import { readBuild, readRepository, unzip, withoutRoot } from '../src/core/read.ts'
import type { Doc } from '../src/core/types.ts'
import { fixtureContent } from './fixture.ts'

const textOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)

test('the fixture passes the check and reports sizes and version', () => {
  const content = fixtureContent()
  const result = checkContent(content)
  assert.deepEqual(result.refusals, [])
  assert.deepEqual(result.notes, [])
  assert.equal(result.version, '1.2')
  assert.equal(result.sizes.clubs, 3)
  assert.equal(result.sizes.players.forward, 1)
  assert.equal(result.sizes.players.defender, 1)
  assert.equal(result.sizes.coaches, 2)
  assert.equal(result.sizes.referees, 1)
})

test('repositoryZip reads back as the same content and exports the same bytes twice', () => {
  const content = fixtureContent()
  const folder = zipName(String(content.manifest.name))
  const first = repositoryZip(content, folder)
  const second = repositoryZip(fixtureContent(), folder)
  assert.deepEqual(first, second)

  const { entries, skipped } = unzip(first)
  assert.deepEqual(skipped, [])
  assert.ok([...entries.keys()].every((path) => path.startsWith(`${folder}/`)))
  const repo = readRepository(withoutRoot(entries))
  assert.equal(repo.from, 'files')
  assert.deepEqual(repo.skipped, [])
  assert.deepEqual(repo.content.manifest, content.manifest)
  assert.deepEqual(repo.content.people, content.people)
  assert.deepEqual(repo.content.clubs, content.clubs)
  assert.deepEqual(repo.content.nations, content.nations)
  assert.deepEqual(repo.content.extras, content.extras)
})

test('the zip holds the built file and the extra README byte for byte', () => {
  const content = fixtureContent()
  const folder = zipName(String(content.manifest.name))
  const bytes = repositoryZip(content, folder)
  const { entries } = unzip(bytes)
  const built = entries.get(`${folder}/build/almanac.json`)
  assert.ok(built)
  assert.equal(textOf(built), builtText(toFiles(content)))
  assert.deepEqual(built, buildBytes(content))
  assert.deepEqual(entries.get(`${folder}/README.md`), content.extras.get('README.md'))
})

test('a refused almanac reports refusals and sizes, and leaves the build out when asked', () => {
  const content = fixtureContent()
  content.manifest.name = ''
  const result = checkContent(content)
  assert.ok(result.refusals.length > 0)
  assert.equal(result.sizes.clubs, 3)
  const folder = zipName(String(content.manifest.name))
  const withoutBuild = repositoryZip(content, folder, false)
  const { entries } = unzip(withoutBuild)
  assert.equal(entries.has(`${folder}/build/almanac.json`), false)
  assert.ok(entries.has(`${folder}/manifest.json`))
})

test('versionFor raises a 1.1 manifest to 1.2 when a 1.2 field is present and keeps newer versions', () => {
  const content = fixtureContent()
  content.manifest.formatVersion = '1.1'
  assert.equal(versionFor(toFiles(content)), '1.2')
  assert.equal(checkContent(content).version, '1.2')

  const newer = fixtureContent()
  newer.manifest.formatVersion = '1.3'
  assert.equal(versionFor(toFiles(newer)), '1.3')
  assert.equal(checkContent(newer).version, '1.3')
})

test('the build opened with readBuild has the same content except the extensions buildExtensions leaves out', () => {
  const content = fixtureContent()
  const built = readBuild(buildBytes(content))
  const trim = (doc: Doc, kept: string | null): Doc => {
    const { extensions: _extensions, ...rest } = doc
    return kept === null ? rest : { ...rest, extensions: { 'test-app': { kept } } }
  }
  const peopleKept: Record<string, string | null> = {
    'arlo-fenn-1990': 'arlo-kept',
    'bettina-quill-1985': 'bettina-kept',
    'cormac-hale-1960': null,
    'daria-lowe-1975': 'daria-kept',
  }
  const clubsKept: Record<string, string | null> = {
    'ashford-vale-1901': 'club-kept',
    'brimwick-town-1920': null,
    'cinderport-rovers-1888': null,
  }
  const expected = {
    manifest: trim(content.manifest, 'manifest-kept'),
    people: new Map([...content.people].map(([id, doc]) => [id, trim(doc, peopleKept[id] ?? null)])),
    clubs: new Map([...content.clubs].map(([id, doc]) => [id, trim(doc, clubsKept[id] ?? null)])),
    nations: new Map([...content.nations].map(([id, doc]) => [id, trim(doc, id === 'ENG' ? 'nation-kept' : null)])),
    extras: new Map<string, Uint8Array>(),
  }
  assert.deepEqual(built, expected)
})

test('areas must number 2 to 4', () => {
  const one = fixtureContent()
  one.manifest.areas = [{ id: 'north', name: 'Northern League' }]
  assert.ok(checkContent(one).refusals.some((refusal) => refusal.file === 'manifest.json' && refusal.pointer === '/areas'))

  const five = fixtureContent()
  five.manifest.areas = [
    { id: 'north', name: 'Northern League' },
    { id: 'south', name: 'Southern League' },
    { id: 'east', name: 'Eastern League' },
    { id: 'west', name: 'Western League' },
    { id: 'central', name: 'Central League' },
  ]
  assert.ok(checkContent(five).refusals.some((refusal) => refusal.file === 'manifest.json' && refusal.pointer === '/areas'))
})

test('every main club names an area, except one with playable false', () => {
  const missing = fixtureContent()
  const brimwick = missing.clubs.get('brimwick-town-1920')!
  delete brimwick.area
  const refused = checkContent(missing)
  assert.ok(refused.refusals.some((refusal) => refusal.code === 'area' && refusal.file === 'clubs/brimwick-town-1920.json'))

  const keptOut = fixtureContent()
  const brimwickKeptOut = keptOut.clubs.get('brimwick-town-1920')!
  delete brimwickKeptOut.area
  brimwickKeptOut.playable = false
  assert.deepEqual(checkContent(keptOut).refusals, [])

  const otherMissing = fixtureContent()
  delete otherMissing.clubs.get('ashford-vale-1901')!.area
  assert.ok(checkContent(otherMissing).refusals.some((refusal) => refusal.code === 'area'))
})

test('zipName slugs the name and falls back to almanac', () => {
  assert.equal(zipName('Made Up Almanac'), 'made-up-almanac')
  assert.equal(zipName('  '), 'almanac')
  assert.equal(zipName('!!!'), 'almanac')
})

test('toFiles shares the stored maps', () => {
  const content = fixtureContent()
  const files: AlmanacFiles = toFiles(content)
  assert.equal(files.people, content.people)
  assert.equal(files.clubs, content.clubs)
  assert.equal(files.nations, content.nations)
  assert.equal(files.manifest, content.manifest)
})

test('repositoryFiles holds the canonical files, the built file and the extras marked extra', () => {
  const content = fixtureContent()
  content.extras.set('manifest.json', new TextEncoder().encode('collision'))
  const files = repositoryFiles(content)
  const canonical = canonicalFiles(toFiles(content)).map(({ file }) => file)
  assert.deepEqual(files.map(({ path }) => path), [...canonical, 'build/almanac.json', 'README.md'])
  const byPath = new Map(files.map((item) => [item.path, item]))
  assert.deepEqual(byPath.get('build/almanac.json')!.bytes, buildBytes(content))
  assert.equal(byPath.get('build/almanac.json')!.extra, undefined)
  assert.equal(byPath.get('README.md')!.extra, true)
  assert.deepEqual(byPath.get('README.md')!.bytes, content.extras.get('README.md'))
  assert.equal(files.filter((item) => item.path === 'manifest.json').length, 1)
  assert.equal(textOf(byPath.get('manifest.json')!.bytes), canonicalFiles(toFiles(content)).find(({ file }) => file === 'manifest.json')!.text)
})

test('a built text over 38,000,000 UTF-8 bytes is written compacted', () => {
  const content = fixtureContent()
  content.manifest.description = 'x'.repeat(38_000_000)
  const original = builtText(toFiles(content))
  const originalBytes = new TextEncoder().encode(original)
  assert.ok(originalBytes.byteLength > 38_000_000)
  const built = repositoryFiles(content).find((item) => item.path === 'build/almanac.json')!
  const compact = JSON.stringify(JSON.parse(original))
  assert.equal(textOf(built.bytes), compact)
  assert.ok(built.bytes.byteLength < originalBytes.byteLength)
  assert.deepEqual(repositoryZip(content, 'bank').byteLength > 0, true)
})
