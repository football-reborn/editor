import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'

import { openExisting, openStore, StoreError } from '../src/core/db.ts'
import type { AlmanacContent, Doc } from '../src/core/types.ts'

function content(): AlmanacContent {
  const person: Doc = {
    name: { known: 'Dario Selvanotte' },
    born: '1979-04-02',
    nationality: 'ITA',
    ['__proto__']: { kept: 1 },
    extensions: { myApp: { x: 1 } },
    odd: true,
    player: {
      role: 'forward',
      mainPosition: 'CFW',
      stature: 200,
      mainClub: 'brackwater-rovers-1889',
      career: [{ season: '1998/99', club: 'brackwater-rovers-1889' }],
      honours: [{ team: 'brackwater-rovers-1889', competition: 'League Cup', season: '2000/01' }],
    },
  }
  return {
    manifest: { name: 'Made Up Legends', formatVersion: '1.1', extensions: { keep: 1 } },
    people: new Map([['dario-selvanotte-1979', person]]),
    clubs: new Map([
      ['brackwater-rovers-1889', { name: 'Brackwater Rovers', country: 'ENG', founded: '1889', extensions: { myApp: { badge: 'gold' } } }],
      ['sporting-valdenza-1921', { name: 'Sporting Valdenza', country: 'ITA', founded: '1921' }],
    ]),
    nations: new Map([['ENG', { trophies: [{ competition: 'League Cup', season: '2000/01' }] }]]),
    extras: new Map([['README.md', new Uint8Array([1, 2, 3])], ['LICENSE', new Uint8Array([4])]]),
  }
}

async function fresh() {
  const factory = new IDBFactory()
  return openStore(factory, 'test-' + Math.random(), IDBKeyRange)
}

function openRaw(factory: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function rawKeys(db: IDBDatabase, storeName: string): Promise<IDBValidKey[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAllKeys()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function manyContent(n: number): AlmanacContent {
  const base = content()
  const people = new Map<string, Doc>()
  for (let i = 0; i < n; i++) {
    const id = `person-${String(i).padStart(4, '0')}-1990`
    people.set(id, { name: { known: `Person ${i}` }, born: '1990', nationality: 'ENG' })
  }
  return { ...base, people }
}

test('create, list, info, manifest, heads, docs and content round trip', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'file', label: 'x.zip' })
  assert.equal(info.revision, 1)
  assert.equal(info.exported, null)
  assert.equal(info.name, 'Made Up Legends')
  assert.deepEqual([info.people, info.clubs, info.nations], [1, 2, 1])
  assert.equal((await store.list())[0].key, info.key)
  assert.deepEqual(await store.info(info.key), info)
  assert.equal(await store.info('missing'), null)
  assert.deepEqual((await store.manifest(info.key))?.extensions, { keep: 1 })
  const heads = await store.heads(info.key)
  assert.deepEqual(heads.people.map((p) => p.name), ['Dario Selvanotte'])
  assert.deepEqual(heads.clubs.map((c) => c.id), ['brackwater-rovers-1889', 'sporting-valdenza-1921'])
  assert.deepEqual(heads.nations, [{ id: 'ENG', trophies: 1 }])
  const doc = await store.doc(info.key, 'people', 'dario-selvanotte-1979')
  assert.equal(doc?.odd, true)
  assert.equal(Object.hasOwn(doc ?? {}, '__proto__'), true)
  assert.equal(await store.doc(info.key, 'people', 'nope'), null)
  const all = await store.content(info.key)
  assert.equal(all.manifest.name, 'Made Up Legends')
  assert.equal(all.people.size, 1)
  assert.equal(all.clubs.size, 2)
  assert.equal(all.nations.size, 1)
  assert.deepEqual([...all.extras.get('README.md') ?? []], [1, 2, 3])
})

test('atomic create leaves nothing when a value cannot be stored', async () => {
  const store = await fresh()
  const bad = content()
  bad.clubs.set('broken-club', { name: 'Broken', fn: () => 1 })
  await assert.rejects(
    store.create(bad, { type: 'new', label: 'new' }),
    (err: unknown) => err instanceof StoreError && err.code === 'failed',
  )
  assert.deepEqual(await store.list(), [])
})

test('mutations update counts, revision and changedAt, and markExported leaves revision alone', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'new', label: 'new' })
  const before = await store.info(info.key)
  assert.ok(before)
  const updated = await store.put(info.key, 'clubs', 'new-club-2000', { name: 'New Club', country: 'ITA', custom: 1 })
  assert.equal(updated, undefined)
  const afterPut = await store.info(info.key)
  assert.equal(afterPut?.clubs, 3)
  assert.equal(afterPut?.revision, 2)
  assert.ok((afterPut?.changedAt ?? 0) >= before.changedAt)
  assert.deepEqual(await store.doc(info.key, 'clubs', 'new-club-2000'), { name: 'New Club', country: 'ITA', custom: 1 })
  await store.put(info.key, 'clubs', 'new-club-2000', { name: 'New Club', country: 'ITA', custom: 2 })
  assert.equal((await store.info(info.key))?.clubs, 3)
  assert.equal((await store.info(info.key))?.revision, 3)
  await assert.rejects(
    store.add(info.key, 'clubs', 'new-club-2000', { name: 'Dup' }),
    (err: unknown) => err instanceof StoreError && err.code === 'exists',
  )
  await store.add(info.key, 'clubs', 'another-club-2001', { name: 'Another' })
  assert.equal((await store.info(info.key))?.clubs, 4)
  await store.removeDoc(info.key, 'clubs', 'another-club-2001')
  const afterRemove = await store.info(info.key)
  assert.equal(afterRemove?.clubs, 3)
  assert.equal(afterRemove?.revision, 5)
  await store.putManifest(info.key, { name: 'Renamed Almanac', formatVersion: '1.1' })
  const afterManifest = await store.info(info.key)
  assert.equal(afterManifest?.name, 'Renamed Almanac')
  assert.equal(afterManifest?.revision, 6)
  const rev = afterManifest?.revision ?? 0
  const changed = afterManifest?.changedAt ?? 0
  await store.markExported(info.key, rev)
  const afterExport = await store.info(info.key)
  assert.equal(afterExport?.revision, rev)
  assert.equal(afterExport?.changedAt, changed)
  assert.equal(afterExport?.exported?.revision, rev)
  assert.equal(typeof afterExport?.exported?.at, 'number')
  assert.equal((await store.manifest(info.key))?.name, 'Renamed Almanac')
})

test('putMany writes in one transaction and counts only new ids', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'new', label: 'new' })
  const rev = info.revision
  await store.putMany(info.key, [
    { folder: 'clubs', id: 'third-club-1930', doc: { name: 'Third Club', country: 'ENG' } },
    { folder: 'clubs', id: 'brackwater-rovers-1889', doc: { name: 'Brackwater Rovers', country: 'ENG', changed: true } },
    { folder: 'people', id: 'new-person-2000', doc: { name: { known: 'New Person' }, born: '2000' } },
  ])
  const next = await store.info(info.key)
  assert.equal(next?.clubs, 3)
  assert.equal(next?.people, 2)
  assert.equal(next?.revision, rev + 1)
  assert.equal((await store.doc(info.key, 'clubs', 'brackwater-rovers-1889'))?.changed, true)
  assert.equal((await store.doc(info.key, 'people', 'new-person-2000'))?.born, '2000')
})

test('whoRefers finds people by team, with and without a trophy', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'new', label: 'new' })
  const all = await store.whoRefers(info.key, 'brackwater-rovers-1889')
  assert.equal(all.length, 1)
  assert.equal(all[0].id, 'dario-selvanotte-1979')
  assert.equal(all[0].name, 'Dario Selvanotte')
  assert.deepEqual(all[0].refs.map((r) => r.kind), ['mainClub', 'career', 'honour'])
  const cup = await store.whoRefers(info.key, 'brackwater-rovers-1889', { competition: 'League Cup', season: '2000/01' })
  assert.equal(cup.length, 1)
  assert.deepEqual(cup[0].refs.map((r) => r.kind), ['honour'])
  assert.equal(cup[0].refs[0].label, 'League Cup 2000/01')
  assert.deepEqual(await store.whoRefers(info.key, 'brackwater-rovers-1889', { competition: 'League Cup', season: '1999/00' }), [])
  assert.deepEqual(await store.whoRefers(info.key, 'ITA'), [])
})

test('renameDoc moves a club, rewrites people in one transaction, and keeps extras and unknown fields', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'new', label: 'new' })
  await assert.rejects(store.renameDoc(info.key, 'clubs', 'brackwater-rovers-1889', 'sporting-valdenza-1921'),
    (err: unknown) => err instanceof StoreError && err.code === 'exists')
  const rewritten = await store.renameDoc(info.key, 'clubs', 'brackwater-rovers-1889', 'brackwater-rovers-1889-new')
  assert.equal(rewritten, 1)
  assert.equal(await store.doc(info.key, 'clubs', 'brackwater-rovers-1889'), null)
  const club = await store.doc(info.key, 'clubs', 'brackwater-rovers-1889-new')
  assert.deepEqual(club?.extensions, { myApp: { badge: 'gold' } })
  const person = await store.doc(info.key, 'people', 'dario-selvanotte-1979')
  assert.equal(Object.hasOwn(person ?? {}, '__proto__'), true)
  assert.deepEqual(person?.extensions, { myApp: { x: 1 } })
  const player = person?.player as Doc
  assert.equal(player.mainClub, 'brackwater-rovers-1889-new')
  assert.equal(((player.career as Doc[])[0]).club, 'brackwater-rovers-1889-new')
  assert.equal(((player.honours as Doc[])[0]).team, 'brackwater-rovers-1889-new')
  const heads = await store.heads(info.key)
  const head = heads.people[0]
  assert.deepEqual(head.teams, ['brackwater-rovers-1889-new'])
  assert.equal(head.mainClub, 'brackwater-rovers-1889-new')
  assert.deepEqual(heads.clubs.map((c) => c.id), ['brackwater-rovers-1889-new', 'sporting-valdenza-1921'])
  assert.equal((await store.info(info.key))?.clubs, 2)
  assert.equal((await store.info(info.key))?.revision, 2)
  const renamedPerson = await store.renameDoc(info.key, 'people', 'dario-selvanotte-1979', 'dario-selvanotte-1979-new')
  assert.equal(renamedPerson, 0)
  assert.equal((await store.doc(info.key, 'people', 'dario-selvanotte-1979-new'))?.born, '1979-04-02')
  assert.equal((await store.heads(info.key)).people[0].id, 'dario-selvanotte-1979-new')
})

test('duplicate copies files, heads and extras and changes name and origin', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'file', label: 'x.zip' })
  await store.markExported(info.key, 1)
  const copy = await store.duplicate(info.key, 'Copy Name')
  assert.notEqual(copy.key, info.key)
  assert.equal(copy.name, 'Copy Name')
  assert.deepEqual(copy.origin, { type: 'copy', label: 'Made Up Legends' })
  assert.equal(copy.exported, null)
  assert.deepEqual([copy.people, copy.clubs, copy.nations], [1, 2, 1])
  assert.equal((await store.manifest(copy.key))?.name, 'Copy Name')
  assert.equal((await store.manifest(copy.key))?.extensions && ((await store.manifest(copy.key))?.extensions as Doc).keep, 1)
  assert.equal((await store.doc(copy.key, 'people', 'dario-selvanotte-1979'))?.odd, true)
  assert.equal((await store.heads(copy.key)).people.length, 1)
  assert.deepEqual([...(await store.content(copy.key)).extras.get('LICENSE') ?? []], [4])
  assert.equal((await store.list()).length, 2)
})

test('remove deletes everything and later changes reject gone', async () => {
  const store = await fresh()
  const info = await store.create(content(), { type: 'new', label: 'new' })
  await store.remove(info.key)
  await store.purge()
  assert.equal(await store.info(info.key), null)
  assert.equal(await store.manifest(info.key), null)
  assert.deepEqual(await store.heads(info.key), { people: [], clubs: [], nations: [] })
  const gone = (err: unknown) => err instanceof StoreError && err.code === 'gone'
  await assert.rejects(store.put(info.key, 'clubs', 'x', { name: 'x' }), gone)
  await assert.rejects(store.add(info.key, 'clubs', 'x', { name: 'x' }), gone)
  await assert.rejects(store.putManifest(info.key, { name: 'x' }), gone)
  await assert.rejects(store.markExported(info.key, 1), gone)
  await assert.rejects(store.duplicate(info.key, 'x'), gone)
  await assert.rejects(store.putMany(info.key, []), gone)
  await assert.rejects(store.renameDoc(info.key, 'clubs', 'a', 'b'), gone)
  await assert.rejects(store.content(info.key), gone)
})

test('openExisting gives null and creates nothing when the database is absent', async () => {
  const factory = new IDBFactory()
  const read = await openExisting(factory, 'absent-' + Math.random(), IDBKeyRange)
  assert.equal(read, null)
  assert.deepEqual(await factory.databases(), [])
})

test('openExisting gives null when a store is missing', async () => {
  const factory = new IDBFactory()
  const name = 'incomplete-' + Math.random()
  await new Promise<void>((resolve, reject) => {
    const request = factory.open(name, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('other')
    }
    request.onsuccess = () => {
      request.result.close()
      resolve()
    }
    request.onerror = () => reject(request.error)
  })
  const read = await openExisting(factory, name, IDBKeyRange)
  assert.equal(read, null)
  assert.equal((await factory.databases()).length, 1)
})

test('openExisting reads an existing database and lists like openStore', async () => {
  const factory = new IDBFactory()
  const name = 'existing-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const a = await store.create(content(), { type: 'file', label: 'x.zip' })
  const read = await openExisting(factory, name, IDBKeyRange)
  if (!read) return assert.fail('openExisting returned null for an existing database')
  assert.deepEqual(await read.list(), await store.list())
  assert.deepEqual(await read.info(a.key), await store.info(a.key))
  assert.equal((await read.content(a.key)).manifest.name, 'Made Up Legends')
  read.close()
})

test('malformed documents never throw when stored or read', async () => {
  const store = await fresh()
  const info = await store.create({
    manifest: {},
    people: new Map([['odd-1', { name: 7, born: [], player: { mainClub: 5, career: 'bad', honours: [null] }, coach: 'yes' }]]),
    clubs: new Map([['odd-club', { colours: 3, playable: 'no' }]]),
    nations: new Map([['XXX', { trophies: 'bad' }]]),
    extras: new Map(),
  }, { type: 'new', label: 'new' })
  const heads = await store.heads(info.key)
  assert.equal(heads.people[0].name, 'odd-1')
  assert.equal(heads.clubs[0].playable, true)
  assert.equal(heads.nations[0].trophies, 0)
  assert.equal((await store.whoRefers(info.key, '5')).length, 0)
})


test('remove resolves while a readonly transaction on files is held open', async () => {
  const factory = new IDBFactory()
  const name = 'remove-open-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const info = await store.create(content(), { type: 'new', label: 'new' })
  const raw = await openRaw(factory, name)
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = raw.transaction('files', 'readwrite')
      const files = tx.objectStore('files')
      for (let i = 0; i < 1000; i++) files.put({ i }, [info.key, 'people', `dummy-${i}`])
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    let txCompleted = false
    let removal: Promise<void> | null = null
    let removeSettledWhileOpen = false
    const txDone = new Promise<void>((resolve) => {
      const tx = raw.transaction('files', 'readonly')
      tx.oncomplete = () => { txCompleted = true; resolve() }
      tx.onabort = () => { txCompleted = true; resolve() }
      const request = tx.objectStore('files').openCursor()
      let started = false
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        if (!started) {
          started = true
          removal = store.remove(info.key)
          void removal.then(() => { removeSettledWhileOpen = !txCompleted })
        }
        cursor.continue()
      }
    })
    await txDone
    if (!removal) removal = store.remove(info.key)
    await removal
    assert.equal(removeSettledWhileOpen, true)
  } finally {
    raw.close()
  }
})

test('remove hides the bank and purge leaves no record while another stays whole', async () => {
  const factory = new IDBFactory()
  const name = 'purge-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const keep = await store.create(content(), { type: 'new', label: 'keep' })
  const drop = await store.create(content(), { type: 'new', label: 'drop' })
  const keepContent = await store.content(keep.key)
  await store.remove(drop.key)
  assert.deepEqual((await store.list()).map((a) => a.key), [keep.key])
  assert.equal(await store.info(drop.key), null)
  await store.purge()
  assert.deepEqual((await store.list()).map((a) => a.key), [keep.key])
  assert.equal(await store.info(drop.key), null)
  assert.equal(await store.manifest(drop.key), null)
  assert.deepEqual(await store.heads(drop.key), { people: [], clubs: [], nations: [] })
  const raw = await openRaw(factory, name)
  try {
    for (const storeName of ['almanacs', 'files', 'heads', 'extras']) {
      const keys = await rawKeys(raw, storeName)
      const left = keys.filter((k) => Array.isArray(k) ? k[0] === drop.key : k === drop.key)
      assert.deepEqual(left, [], storeName)
    }
    const files = await rawKeys(raw, 'files')
    assert.ok(files.some((k) => Array.isArray(k) && k[0] === keep.key))
  } finally {
    raw.close()
  }
  assert.deepEqual(await store.content(keep.key), keepContent)
})

test('a create that fails half-way leaves nothing after purge', async () => {
  const factory = new IDBFactory()
  const name = 'create-fail-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  const bad = manyContent(600)
  bad.clubs.set('broken-club', { name: 'Broken', fn: () => 1 })
  await assert.rejects(
    store.create(bad, { type: 'new', label: 'new' }),
    (err: unknown) => err instanceof StoreError && err.code === 'failed',
  )
  assert.deepEqual(await store.list(), [])
  await store.purge()
  assert.deepEqual(await store.list(), [])
  const raw = await openRaw(factory, name)
  try {
    for (const storeName of ['almanacs', 'files', 'heads', 'extras']) {
      assert.deepEqual(await rawKeys(raw, storeName), [], storeName)
    }
  } finally {
    raw.close()
  }
})

test('purge removes old loading rows and leaves fresh ones', async () => {
  const factory = new IDBFactory()
  const name = 'loading-' + Math.random()
  const store = await openStore(factory, name, IDBKeyRange)
  assert.equal(await store.hasMarked(), false)
  const raw = await openRaw(factory, name)
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = raw.transaction(['almanacs', 'files', 'heads', 'extras'], 'readwrite')
      const now = Date.now()
      const almanacs = tx.objectStore('almanacs')
      almanacs.put({ key: 'old', state: 'loading', createdAt: now - 2 * 60 * 60 * 1000 })
      almanacs.put({ key: 'fresh', state: 'loading', createdAt: now })
      const files = tx.objectStore('files')
      files.put({ a: 1 }, ['old', 'manifest', ''])
      files.put({ a: 2 }, ['fresh', 'manifest', ''])
      const heads = tx.objectStore('heads')
      heads.put({ id: 'p' }, ['old', 'people', 'p'])
      heads.put({ id: 'p' }, ['fresh', 'people', 'p'])
      const extras = tx.objectStore('extras')
      extras.put(new Uint8Array([1]), ['old', 'README.md'])
      extras.put(new Uint8Array([2]), ['fresh', 'README.md'])
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    assert.equal(await store.hasMarked(), true)
    assert.equal(await store.info('old'), null)
    assert.equal(await store.info('fresh'), null)
    assert.deepEqual(await store.list(), [])
    await store.purge()
    assert.deepEqual(await rawKeys(raw, 'almanacs'), ['fresh'])
    for (const storeName of ['files', 'heads', 'extras']) {
      const keys = await rawKeys(raw, storeName)
      assert.equal(keys.some((k) => Array.isArray(k) && k[0] === 'old'), false, storeName)
      assert.equal(keys.some((k) => Array.isArray(k) && k[0] === 'fresh'), true, storeName)
    }
    assert.equal(await store.hasMarked(), true)
  } finally {
    raw.close()
  }
})

test('content and duplicate equal the source over several chunks and progress reaches the total', async () => {
  const store = await fresh()
  const source = manyContent(1300)
  const total = 1300 + 2 + 1
  const created: { done: number; total: number }[] = []
  const info = await store.create(source, { type: 'new', label: 'new' }, (done, count) => created.push({ done, total: count }))
  assert.ok(created.length >= 3)
  assert.ok(created.every((p) => p.total === total))
  assert.deepEqual(created[created.length - 1], { done: total, total })
  assert.deepEqual(await store.content(info.key), source)
  const copied: { done: number; total: number }[] = []
  const copy = await store.duplicate(info.key, 'Copy Name', (done, count) => copied.push({ done, total: count }))
  assert.equal(copy.name, 'Copy Name')
  assert.deepEqual([copy.people, copy.clubs, copy.nations], [1300, 2, 1])
  assert.ok(copied.length > 0)
  assert.ok(copied.every((p) => p.total === total))
  assert.deepEqual(copied[copied.length - 1], { done: total, total })
  const copyContent = await store.content(copy.key)
  assert.deepEqual(copyContent.people, source.people)
  assert.deepEqual(copyContent.clubs, source.clubs)
  assert.deepEqual(copyContent.nations, source.nations)
  assert.deepEqual(copyContent.extras, source.extras)
  assert.deepEqual(copyContent.manifest, { ...source.manifest, name: 'Copy Name' })
})
