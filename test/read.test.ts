import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync } from 'fflate'

import {
  LIMITS, ReadError, readBuild, readRepository, safePath, unzip, wanted, withoutRoot,
} from '../src/core/read.ts'
import type { Doc } from '../src/core/types.ts'

const enc = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
const bom = (bytes: Uint8Array) => new Uint8Array([0xef, 0xbb, 0xbf, ...bytes])

function builtJson(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    formatVersion: '1.1',
    fingerprint: 'sha256:abc',
    manifest: { name: 'Built Almanac', formatVersion: '1.1' },
    people: { 'dario-1979': { name: { known: 'Dario Selvanotte' }, extensions: { other: 1 } } },
    clubs: { 'brackwater-1889': { name: 'Brackwater Rovers', country: 'ENG' } },
    nations: { ENG: { trophies: [] } },
    ...extra,
  })
}

function patchCentralSizes(zip: Uint8Array, sizes: number[]): Uint8Array {
  const out = zip.slice()
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
  let found = 0
  for (let i = 0; i + 46 <= out.length && found < sizes.length; i++) {
    if (view.getUint32(i, true) === 0x02014b50) {
      view.setUint32(i + 24, sizes[found], true)
      found++
    }
  }
  assert.equal(found, sizes.length)
  return out
}

test('safePath accepts plain relative paths and rejects escapes and controls', () => {
  assert.equal(safePath('manifest.json'), 'manifest.json')
  assert.equal(safePath('people/dario-1979.json'), 'people/dario-1979.json')
  assert.equal(safePath('a'.repeat(300)), 'a'.repeat(300))
  assert.equal(safePath('a'.repeat(301)), null)
  const bads = [
    '', '/abs', 'C:foo', 'C:\\foo', 'a\\b', 'a/../b', '../a', 'a/./b', 'a//b', 'a/',
    '.', '..', 'a\u0000b', 'a\u0007b', 'a\u007fb',
  ]
  for (const bad of bads) assert.equal(safePath(bad), null, bad)
})

test('unzip skips folders silently, reports unsafe names and oversized records', () => {
  const files: Record<string, Uint8Array> = Object.create(null)
  files['dir/'] = new Uint8Array(0)
  files['manifest.json'] = enc({ name: 'Zip' })
  files['../evil.txt'] = new Uint8Array([1])
  files['__proto__'] = new Uint8Array([2])
  files['a/__proto__/b.txt'] = new Uint8Array([3])
  files['people/big-2000.json'] = new Uint8Array(LIMITS.record + 1)
  files['README.md'] = new Uint8Array([4])
  const zip = zipSync(files)
  const { entries, skipped } = unzip(zip)
  assert.deepEqual([...entries.keys()].sort(), ['README.md', 'manifest.json'])
  assert.deepEqual(skipped.filter((s) => s.reason === 'path').map((s) => s.path).sort(), ['../evil.txt', '__proto__', 'a/__proto__/b.txt'])
  assert.deepEqual(skipped.filter((s) => s.reason === 'too-large').map((s) => s.path), ['people/big-2000.json'])
  assert.equal(skipped.some((s) => s.path === 'dir/'), false)
})

test('unzip rejects a lying declared size instead of unpacking past the limit', () => {
  const data = new Uint8Array(LIMITS.record + 100)
  data.fill(97)
  const zip = zipSync({ 'people/lying-2000.json': [data, { level: 0 }] })
  const lying = patchCentralSizes(zip, [100])
  const { entries, skipped } = unzip(lying)
  assert.equal(entries.size, 0)
  assert.deepEqual(skipped, [{ path: 'people/lying-2000.json', reason: 'too-large' }])
})

test('unzip enforces the total unpacked size before unpacking', () => {
  const zip = zipSync({
    'a.txt': [new Uint8Array(10), { level: 0 }],
    'b.txt': [new Uint8Array(10), { level: 0 }],
  })
  const lying = patchCentralSizes(zip, [300 * 1024 * 1024, 200 * 1024 * 1024])
  assert.throws(() => unzip(lying), (err: unknown) => err instanceof ReadError && err.code === 'too-large')
})

test('unzip reports a bad zip as not-zip', () => {
  assert.throws(() => unzip(new Uint8Array([1, 2, 3, 4])), (err: unknown) => err instanceof ReadError && err.code === 'not-zip')
})

test('withoutRoot drops one common GitHub root folder', () => {
  const entries = new Map<string, Uint8Array>([
    ['repo-main/manifest.json', new Uint8Array([1])],
    ['repo-main/people/a.json', new Uint8Array([2])],
  ])
  const stripped = withoutRoot(entries)
  assert.deepEqual([...stripped.keys()], ['manifest.json', 'people/a.json'])
  const top = new Map<string, Uint8Array>([['manifest.json', new Uint8Array([1])]])
  assert.equal(withoutRoot(top), top)
  const mixed = new Map<string, Uint8Array>([
    ['a/manifest.json', new Uint8Array([1])],
    ['b/x.json', new Uint8Array([2])],
  ])
  assert.equal(withoutRoot(mixed), mixed)
  const loose = new Map<string, Uint8Array>([
    ['a/x.json', new Uint8Array([1])],
    ['top.txt', new Uint8Array([2])],
  ])
  assert.equal(withoutRoot(loose), loose)
})

test('wanted filters out repository noise', () => {
  assert.equal(wanted('README.md'), true)
  assert.equal(wanted('build/almanac.json'), true)
  assert.equal(wanted('build/almanac.sqlite'), false)
  assert.equal(wanted('.git/config'), false)
  assert.equal(wanted('node_modules/pkg/index.js'), false)
  assert.equal(wanted('repo/.git/config'), false)
})

test('readBuild restores extensions into files and manifest', () => {
  const json = builtJson({
    extensions: {
      myGame: {
        manifest: { badge: 'gold' },
        people: { note: { 'dario-1979': 'kept' }, absent: { nobody: 'x' } },
        clubs: { motto: { 'brackwater-1889': 'Ever onward' } },
        nations: { flag: { ENG: true } },
      },
    },
  })
  const content = readBuild(json)
  assert.deepEqual(content.manifest.extensions, { myGame: { badge: 'gold' } })
  assert.deepEqual(content.people.get('dario-1979')?.extensions, { other: 1, myGame: { note: 'kept' } })
  assert.deepEqual(content.clubs.get('brackwater-1889')?.extensions, { myGame: { motto: 'Ever onward' } })
  assert.deepEqual(content.nations.get('ENG')?.extensions, { myGame: { flag: true } })
  const fromBytes = readBuild(enc(JSON.parse(json)))
  assert.equal(fromBytes.manifest.name, 'Built Almanac')
})

test('readBuild rejects bad JSON, bad shapes and oversized input', () => {
  assert.throws(() => readBuild(new Uint8Array([0xff, 0xfe])), (err: unknown) => err instanceof ReadError && err.code === 'not-json')
  assert.throws(() => readBuild('{'), (err: unknown) => err instanceof ReadError && err.code === 'not-json')
  assert.throws(() => readBuild('[]'), (err: unknown) => err instanceof ReadError && err.code === 'not-json')
  assert.throws(() => readBuild('{"manifest":{}}'), (err: unknown) => err instanceof ReadError && err.code === 'no-almanac')
  const huge = { byteLength: LIMITS.build + 1 } as unknown as Uint8Array
  assert.throws(() => readBuild(huge), (err: unknown) => err instanceof ReadError && err.code === 'too-large')
})

test('readRepository reads a folder of files with skipped records, layouts and noise', () => {
  const entries = new Map<string, Uint8Array>([
    ['manifest.json', bom(enc({ name: 'Repo Almanac' }))],
    ['people/dario-1979.json', bom(enc({ name: { known: 'Dario' }, extra: 1 }))],
    ['clubs/brackwater-1889.json', enc({ name: 'Brackwater Rovers' })],
    ['nations/ENG.json', enc({ trophies: [] })],
    ['people/bad.json', new Uint8Array([0xff, 0xfe])],
    ['people/arr.json', enc([1, 2])],
    ['people/stray.txt', enc({})],
    ['people/sub/x.json', enc({})],
    ['people/.json', enc({})],
    ['people/big.json', new Uint8Array(LIMITS.record + 1)],
    ['build/almanac.json', enc({ ignored: true })],
    ['.git/config', enc({})],
    ['node_modules/pkg/index.js', enc({})],
    ['README.md', enc('# hi')],
  ])
  const { content, skipped, from } = readRepository(entries)
  assert.equal(from, 'files')
  assert.equal(content.manifest.name, 'Repo Almanac')
  assert.deepEqual([...content.people.keys()], ['dario-1979'])
  assert.deepEqual([...content.clubs.keys()], ['brackwater-1889'])
  assert.deepEqual([...content.nations.keys()], ['ENG'])
  assert.deepEqual([...content.extras.keys()], ['README.md'])
  const reasons = Object.fromEntries(skipped.map((s) => [s.path, s.reason]))
  assert.deepEqual(reasons, {
    'people/bad.json': 'not-json',
    'people/arr.json': 'not-json',
    'people/stray.txt': 'layout',
    'people/sub/x.json': 'layout',
    'people/.json': 'layout',
    'people/big.json': 'too-large',
  })
  assert.equal(skipped.some((s) => s.path.startsWith('.git/') || s.path.startsWith('node_modules/') || s.path.startsWith('build/')), false)
})

test('readRepository limits extras by count and bytes', () => {
  const many = new Map<string, Uint8Array>([['manifest.json', enc({ name: 'Many' })]])
  for (let i = 0; i <= LIMITS.extrasFiles; i++) many.set(`extra/${i}.txt`, new Uint8Array([1]))
  const result = readRepository(many)
  assert.equal(result.content.extras.size, LIMITS.extrasFiles)
  assert.equal(result.skipped.filter((s) => s.reason === 'too-many').length, 1)
  const big = new Map<string, Uint8Array>([
    ['manifest.json', enc({ name: 'Big' })],
    ['big.bin', { byteLength: LIMITS.extrasBytes + 1 } as unknown as Uint8Array],
    ['small.txt', new Uint8Array([1])],
  ])
  const bigResult = readRepository(big)
  assert.deepEqual([...bigResult.content.extras.keys()], ['small.txt'])
  assert.deepEqual(bigResult.skipped, [{ path: 'big.bin', reason: 'too-many' }])
})

test('readRepository falls back to build/almanac.json and keeps extras', () => {
  const entries = new Map<string, Uint8Array>([
    ['build/almanac.json', enc(JSON.parse(builtJson()))],
    ['README.md', enc('readme')],
    ['build/almanac.sqlite', new Uint8Array([1])],
    ['people/x.json', enc({ name: 'ignored in build mode' })],
  ])
  const { content, skipped, from } = readRepository(entries)
  assert.equal(from, 'build')
  assert.equal(content.manifest.name, 'Built Almanac')
  assert.equal(content.people.size, 1)
  assert.deepEqual([...content.extras.keys()], ['README.md'])
  assert.deepEqual(skipped, [])
})

test('readRepository falls back to a lone top-level built JSON file', () => {
  const entries = new Map<string, Uint8Array>([
    ['almanac.json', enc(JSON.parse(builtJson()))],
    ['README.md', enc('readme')],
  ])
  const { content, from } = readRepository(entries)
  assert.equal(from, 'build')
  assert.equal(content.manifest.name, 'Built Almanac')
  assert.deepEqual([...content.extras.keys()], ['README.md'])
  const ambiguous = new Map<string, Uint8Array>([
    ['a.json', enc(JSON.parse(builtJson()))],
    ['b.json', enc({ name: 'other' })],
  ])
  assert.throws(() => readRepository(ambiguous), (err: unknown) => err instanceof ReadError && err.code === 'no-almanac')
})

test('readRepository uses build when manifest is unreadable, and throws no-almanac when nothing is usable', () => {
  const entries = new Map<string, Uint8Array>([
    ['manifest.json', new Uint8Array([0xff])],
    ['build/almanac.json', enc(JSON.parse(builtJson()))],
  ])
  const result = readRepository(entries)
  assert.equal(result.from, 'build')
  assert.deepEqual(result.skipped, [{ path: 'manifest.json', reason: 'not-json' }])
  assert.throws(() => readRepository(new Map([['README.md', enc('x')]])),
    (err: unknown) => err instanceof ReadError && err.code === 'no-almanac')
  const badBuild = new Map<string, Uint8Array>([
    ['manifest.json', new Uint8Array([0xff])],
    ['build/almanac.json', new Uint8Array([0xff])],
  ])
  assert.throws(() => readRepository(badBuild), (err: unknown) => err instanceof ReadError && err.code === 'no-almanac')
})

test('unzip output feeds withoutRoot and readRepository', () => {
  const zip = zipSync({
    'repo-main/manifest.json': enc({ name: 'Zipped' }),
    'repo-main/people/dario-1979.json': enc({ name: { known: 'Dario' } }),
    'repo-main/README.md': new Uint8Array([1]),
  })
  const { entries } = unzip(zip)
  const result = readRepository(withoutRoot(entries))
  assert.equal(result.from, 'files')
  assert.equal(result.content.manifest.name, 'Zipped')
  assert.equal(result.content.people.get('dario-1979')?.name && (result.content.people.get('dario-1979')?.name as Doc).known, 'Dario')
  assert.deepEqual([...result.content.extras.keys()], ['README.md'])
})
