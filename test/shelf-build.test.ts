import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'

import { openExisting, openStore } from '../src/core/db.ts'
import { buildBytes, checkContent, raised } from '../src/core/export.ts'
import { buildFromStore } from '../src/shelf/build.ts'
import { fixtureContent } from './fixture.ts'

const bytesOf = (buffer: ArrayBuffer): Uint8Array => new Uint8Array(buffer)

test('buildFromStore gives the same bytes as buildBytes and leaves the store alone', async () => {
  const factory = new IDBFactory()
  const name = 'shelf-build-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const content = fixtureContent()
  const info = await store.create(content, { type: 'file', label: 'x.zip' })
  const result = await buildFromStore(() => openExisting(factory, name, IDBKeyRange), info.key)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.name, 'Made Up Almanac')
  assert.deepEqual(bytesOf(result.bytes), buildBytes(content))
})

test('a manifest whose version is raised builds raised bytes without changing the stored almanac', async () => {
  const factory = new IDBFactory()
  const name = 'shelf-build-raised-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const content = fixtureContent()
  content.manifest.formatVersion = '1.1'
  assert.notEqual(raised(content), content)
  assert.equal(raised(content).manifest.formatVersion, '1.2')
  const info = await store.create(content, { type: 'new', label: 'new' })
  await store.markExported(info.key, info.revision)
  const beforeInfo = await store.info(info.key)
  const beforeManifest = await store.manifest(info.key)
  assert.equal(beforeManifest?.formatVersion, '1.1')

  const result = await buildFromStore(() => openExisting(factory, name, IDBKeyRange), info.key)
  assert.equal(result.ok, true)
  if (!result.ok) return
  const expected = fixtureContent()
  expected.manifest.formatVersion = '1.2'
  assert.deepEqual(bytesOf(result.bytes), buildBytes(expected))

  assert.deepEqual(await store.manifest(info.key), beforeManifest)
  assert.equal((await store.manifest(info.key))?.formatVersion, '1.1')
  assert.deepEqual(await store.info(info.key), beforeInfo)
  assert.equal((await store.info(info.key))?.revision, info.revision)
})

test('an almanac that checkContent refuses is still built', async () => {
  const factory = new IDBFactory()
  const name = 'shelf-build-refused-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const content = fixtureContent()
  content.manifest.name = ''
  assert.ok(checkContent(content).refusals.length > 0)
  const info = await store.create(content, { type: 'new', label: 'new' })
  const result = await buildFromStore(() => openExisting(factory, name, IDBKeyRange), info.key)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(bytesOf(result.bytes), buildBytes(content))
})

test('an unknown key gives gone', async () => {
  const factory = new IDBFactory()
  const name = 'shelf-build-missing-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  await store.create(fixtureContent(), { type: 'new', label: 'new' })
  const result = await buildFromStore(() => openExisting(factory, name, IDBKeyRange), 'missing-key')
  assert.deepEqual(result, { ok: false, code: 'gone' })
})

test('an absent database gives gone and stays absent', async () => {
  const factory = new IDBFactory()
  const result = await buildFromStore(() => openExisting(factory, 'absent-shelf-db', IDBKeyRange), 'key')
  assert.deepEqual(result, { ok: false, code: 'gone' })
  assert.deepEqual(await factory.databases(), [])
})
