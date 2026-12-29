// IndexedDB storage for almanacs: one transaction per change, files, heads, extras and revision bookkeeping.

import type {
  AlmanacContent, AlmanacInfo, ClubHead, Doc, Folder, Heads, NationHead, Origin, PersonHead,
} from './types.ts'
import { clubHead, nationHead, personHead, refsOf, replaceTeam, type Ref } from './heads.ts'
import { getAt, isDoc, pathOf, setAt, text } from './values.ts'

export type StoreErrorCode = 'exists' | 'gone' | 'full' | 'failed'

export class StoreError extends Error {
  readonly code: StoreErrorCode

  constructor(code: StoreErrorCode, message: string = code) {
    super(message)
    this.name = 'StoreError'
    this.code = code
  }
}

export interface Store {
  list(): Promise<AlmanacInfo[]>
  info(key: string): Promise<AlmanacInfo | null>
  create(content: AlmanacContent, origin: Origin, onProgress?: (done: number, total: number) => void): Promise<AlmanacInfo>
  duplicate(key: string, name: string, onProgress?: (done: number, total: number) => void): Promise<AlmanacInfo>
  remove(key: string): Promise<void>
  purge(): Promise<void>
  hasMarked(): Promise<boolean>
  manifest(key: string): Promise<Doc | null>
  putManifest(key: string, doc: Doc): Promise<void>
  heads(key: string): Promise<Heads>
  doc(key: string, folder: Folder, id: string): Promise<Doc | null>
  put(key: string, folder: Folder, id: string, doc: Doc): Promise<void>
  add(key: string, folder: Folder, id: string, doc: Doc): Promise<void>
  removeDoc(key: string, folder: Folder, id: string): Promise<void>
  putMany(key: string, rows: { folder: Folder; id: string; doc: Doc }[]): Promise<void>
  renameDoc(key: string, folder: Folder, from: string, to: string): Promise<number>
  whoRefers(
    key: string,
    team: string,
    trophy?: { competition: string; season: string },
  ): Promise<{ id: string; name: string; refs: Ref[] }[]>
  content(key: string): Promise<AlmanacContent>
  markExported(key: string, revision: number): Promise<void>
}

/** The reading side of a store, closed when the reader is done. */
export type ReadStore = Pick<Store, 'list' | 'info' | 'content'> & { close(): void }

function mapError(err: unknown): StoreError {
  if (err instanceof StoreError) return err
  const name = typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : ''
  if (name === 'QuotaExceededError') return new StoreError('full', 'storage is full')
  if (name === 'ConstraintError') return new StoreError('exists', 'already exists')
  const message = err instanceof Error ? err.message : String(err)
  return new StoreError('failed', message)
}

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('request failed'))
  })
}

function fire(request: IDBRequest, fail: (err: unknown) => void): void {
  request.onerror = () => fail(request.error)
}

async function withTx<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  body: (tx: IDBTransaction, fail: (err: unknown) => void) => Promise<T> | T,
): Promise<T> {
  const tx = db.transaction(stores, mode)
  let failure: unknown = null
  const fail = (err: unknown) => {
    if (failure === null) failure = err
  }
  const completion = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(mapError(failure ?? tx.error ?? new Error('transaction aborted')))
    tx.onerror = () => fail(tx.error)
  })
  completion.catch(() => {})
  try {
    const result = await body(tx, fail)
    await completion
    return result
  } catch (err) {
    try {
      tx.abort()
    } catch {
      // The transaction already finished or aborted.
    }
    throw mapError(failure ?? err)
  }
}

function headOf(folder: Folder, id: string, doc: Doc): PersonHead | ClubHead | NationHead {
  if (folder === 'people') return personHead(id, doc)
  if (folder === 'clubs') return clubHead(id, doc)
  return nationHead(id, doc)
}

function docKey(key: string, folder: string, id: string): IDBValidKey {
  return [key, folder, id]
}

interface RemovedRow { key: string; state: 'removed' }
interface LoadingRow { key: string; state: 'loading'; createdAt: number }
type StoredRow = AlmanacInfo | RemovedRow | LoadingRow

const CHUNK = 500
const LOADING_AGE = 60 * 60 * 1000

function isMarkedRow(row: unknown): row is RemovedRow | LoadingRow {
  if (!row || typeof row !== 'object') return false
  const state = (row as { state?: unknown }).state
  return state === 'removed' || state === 'loading'
}

function infoOf(row: unknown): AlmanacInfo | null {
  if (!row || typeof row !== 'object' || isMarkedRow(row)) return null
  return row as AlmanacInfo
}

function allRange(keyRange: typeof IDBKeyRange, key: string): IDBKeyRange {
  return keyRange.bound([key], [key, []])
}

function afterRange(keyRange: typeof IDBKeyRange, key: string, last: IDBValidKey): IDBKeyRange {
  return keyRange.bound(last, [key, []], true, false)
}

function folderRange(keyRange: typeof IDBKeyRange, key: string, folder: Folder): IDBKeyRange {
  return keyRange.bound([key, folder], [key, folder, []])
}

async function loadInfo(almanacs: IDBObjectStore, key: string): Promise<AlmanacInfo> {
  const info = infoOf(await req(almanacs.get(key)))
  if (!info) throw new StoreError('gone', 'the almanac is gone')
  return info
}

type RecordRow = { folder: Folder; id: string; doc: Doc }

function* recordRows(content: Pick<AlmanacContent, 'people' | 'clubs' | 'nations'>): Generator<RecordRow> {
  for (const [id, doc] of content.people) yield { folder: 'people', id, doc }
  for (const [id, doc] of content.clubs) yield { folder: 'clubs', id, doc }
  for (const [id, doc] of content.nations) yield { folder: 'nations', id, doc }
}

function* batches<T>(rows: Iterable<T>, size: number = CHUNK): Generator<T[]> {
  let batch: T[] = []
  for (const row of rows) {
    batch.push(row)
    if (batch.length === size) {
      yield batch
      batch = []
    }
  }
  if (batch.length > 0) yield batch
}

async function eachChunk(
  db: IDBDatabase,
  storeName: 'files' | 'extras',
  keyRange: typeof IDBKeyRange,
  key: string,
  onChunk: (keys: IDBValidKey[], values: unknown[]) => void,
): Promise<void> {
  let lower: IDBValidKey | null = null
  for (;;) {
    const result = await withTx(db, [storeName], 'readonly', async (tx) => {
      const store = tx.objectStore(storeName)
      const range = lower === null ? allRange(keyRange, key) : afterRange(keyRange, key, lower)
      const keysReq = store.getAllKeys(range, CHUNK)
      const valsReq = store.getAll(range, CHUNK)
      const [keys, vals] = await Promise.all([req(keysReq), req(valsReq)])
      return { keys, vals }
    })
    if (result.keys.length === 0) return
    onChunk(result.keys, result.vals)
    lower = result.keys[result.keys.length - 1]!
  }
}

async function markRemoved(db: IDBDatabase, key: string): Promise<void> {
  await withTx(db, ['almanacs'], 'readwrite', (tx, fail) => {
    const row: StoredRow = { key, state: 'removed' }
    fire(tx.objectStore('almanacs').put(row), fail)
  })
}

async function deleteRange(
  db: IDBDatabase,
  storeName: 'files' | 'heads' | 'extras',
  keyRange: typeof IDBKeyRange,
  key: string,
): Promise<void> {
  // each chunk starts after the last one: from the start, the browser would walk over every record already deleted
  let lower: IDBValidKey | null = null
  for (;;) {
    const last: IDBValidKey | null = await withTx(db, [storeName], 'readwrite', async (tx, fail) => {
      const store = tx.objectStore(storeName)
      const range = lower === null ? allRange(keyRange, key) : afterRange(keyRange, key, lower)
      const keys = await req(store.getAllKeys(range, CHUNK))
      if (keys.length === 0) return null
      fire(store.delete(keyRange.bound(keys[0]!, keys[keys.length - 1]!)), fail)
      return keys[keys.length - 1]!
    })
    if (last === null) return
    lower = last
  }
}

async function purgeRows(db: IDBDatabase, keyRange: typeof IDBKeyRange): Promise<void> {
  const now = Date.now()
  const rows = await withTx(db, ['almanacs'], 'readonly', async (tx) => {
    const all = (await req(tx.objectStore('almanacs').getAll())) as unknown[]
    return all.filter((row) => {
      if (!isMarkedRow(row)) return false
      if (row.state === 'removed') return true
      return typeof row.createdAt === 'number' && row.createdAt < now - LOADING_AGE
    }).map((row) => (row as RemovedRow | LoadingRow).key)
  })
  for (const key of rows) {
    for (const storeName of ['files', 'heads', 'extras'] as const) await deleteRange(db, storeName, keyRange, key)
    await withTx(db, ['almanacs'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const row = await req(almanacs.get(key))
      if (!isMarkedRow(row)) return
      if (row.state === 'loading' && !(typeof row.createdAt === 'number' && row.createdAt < now - LOADING_AGE)) return
      fire(almanacs.delete(key), fail)
    })
  }
}

async function discard(db: IDBDatabase, key: string, keyRange: typeof IDBKeyRange): Promise<void> {
  try {
    await markRemoved(db, key)
  } catch {
    // The row could not be marked; purge still tries.
  }
  try {
    await purgeRows(db, keyRange)
  } catch {
    // A later purge resumes.
  }
}

async function copyFiles(
  db: IDBDatabase,
  keyRange: typeof IDBKeyRange,
  from: string,
  to: string,
  name: string,
  onRecords: (count: number) => void,
): Promise<void> {
  let lower: IDBValidKey | null = null
  for (;;) {
    const result = await withTx(db, ['files'], 'readwrite', async (tx, fail) => {
      const files = tx.objectStore('files')
      const range = lower === null ? allRange(keyRange, from) : afterRange(keyRange, from, lower)
      const keysReq = files.getAllKeys(range, CHUNK)
      const valsReq = files.getAll(range, CHUNK)
      const [keys, vals] = await Promise.all([req(keysReq), req(valsReq)])
      let records = 0
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string' || typeof k[2] !== 'string') continue
        const folder = k[1]
        const id = k[2]
        const value = vals[i]
        const copy = folder === 'manifest' && id === '' && isDoc(value) ? setAt(value, ['name'], name) : value
        fire(files.put(copy, docKey(to, folder, id)), fail)
        if (folder === 'people' || folder === 'clubs' || folder === 'nations') records++
      }
      return { keys, records }
    })
    if (result.keys.length === 0) return
    onRecords(result.records)
    lower = result.keys[result.keys.length - 1]!
  }
}

async function copyHeads(
  db: IDBDatabase,
  keyRange: typeof IDBKeyRange,
  from: string,
  to: string,
  onTick: () => void,
): Promise<void> {
  let lower: IDBValidKey | null = null
  for (;;) {
    const keys = await withTx(db, ['heads'], 'readwrite', async (tx, fail) => {
      const heads = tx.objectStore('heads')
      const range = lower === null ? allRange(keyRange, from) : afterRange(keyRange, from, lower)
      const keysReq = heads.getAllKeys(range, CHUNK)
      const valsReq = heads.getAll(range, CHUNK)
      const [found, vals] = await Promise.all([req(keysReq), req(valsReq)])
      for (let i = 0; i < found.length; i++) {
        const k = found[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string' || typeof k[2] !== 'string') continue
        fire(heads.put(vals[i], docKey(to, k[1], k[2])), fail)
      }
      return found
    })
    if (keys.length === 0) return
    onTick()
    lower = keys[keys.length - 1]!
  }
}

async function copyExtras(
  db: IDBDatabase,
  keyRange: typeof IDBKeyRange,
  from: string,
  to: string,
  onTick: () => void,
): Promise<void> {
  let lower: IDBValidKey | null = null
  for (;;) {
    const keys = await withTx(db, ['extras'], 'readwrite', async (tx, fail) => {
      const extras = tx.objectStore('extras')
      const range = lower === null ? allRange(keyRange, from) : afterRange(keyRange, from, lower)
      const keysReq = extras.getAllKeys(range, CHUNK)
      const valsReq = extras.getAll(range, CHUNK)
      const [found, vals] = await Promise.all([req(keysReq), req(valsReq)])
      for (let i = 0; i < found.length; i++) {
        const k = found[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string') continue
        fire(extras.put(vals[i], [to, k[1]]), fail)
      }
      return found
    })
    if (keys.length === 0) return
    onTick()
    lower = keys[keys.length - 1]!
  }
}

function bumped(info: AlmanacInfo, counts?: Partial<Pick<AlmanacInfo, 'people' | 'clubs' | 'nations'>>): AlmanacInfo {
  return { ...info, ...counts, revision: info.revision + 1, changedAt: Date.now() }
}

function countPatch(folder: Folder, value: number): Partial<Pick<AlmanacInfo, 'people' | 'clubs' | 'nations'>> {
  if (folder === 'people') return { people: value }
  if (folder === 'clubs') return { clubs: value }
  return { nations: value }
}

function honourMatches(doc: Doc, ref: Ref, trophy: { competition: string; season: string }): boolean {
  if (ref.kind !== 'honour') return false
  const rowPath = pathOf(ref.pointer, doc).slice(0, -1)
  const row = getAt(doc, rowPath)
  return isDoc(row) && text(row.competition) === trophy.competition && text(row.season) === trophy.season
}

export async function openStore(
  factory: IDBFactory = indexedDB,
  name = 'almanac-editor',
  keyRange: typeof IDBKeyRange = globalThis.IDBKeyRange,
): Promise<Store> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = factory.open(name, 1)
    } catch (err) {
      reject(mapError(err))
      return
    }
    request.onupgradeneeded = () => {
      const d = request.result
      if (!d.objectStoreNames.contains('almanacs')) d.createObjectStore('almanacs', { keyPath: 'key' })
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files')
      if (!d.objectStoreNames.contains('heads')) d.createObjectStore('heads')
      if (!d.objectStoreNames.contains('extras')) d.createObjectStore('extras')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(mapError(request.error))
  })
  db.onversionchange = () => db.close()
  return storeOf(db, keyRange)
}

/** Opens the database only when it already exists; absent or incomplete databases give null and nothing is created. */
export async function openExisting(
  factory: IDBFactory = indexedDB,
  name = 'almanac-editor',
  keyRange: typeof IDBKeyRange = globalThis.IDBKeyRange,
): Promise<ReadStore | null> {
  const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = factory.open(name)
    } catch (err) {
      reject(mapError(err))
      return
    }
    let missing = false
    request.onupgradeneeded = () => {
      missing = true
      try {
        request.transaction?.abort()
      } catch {
        // The upgrade transaction already ended.
      }
    }
    request.onsuccess = () => {
      if (missing) {
        request.result.close()
        resolve(null)
      } else {
        resolve(request.result)
      }
    }
    request.onerror = () => {
      if (missing) resolve(null)
      else reject(mapError(request.error))
    }
  })
  if (!db) return null
  const names = db.objectStoreNames
  if (!names.contains('almanacs') || !names.contains('files') || !names.contains('extras')) {
    db.close()
    return null
  }
  db.onversionchange = () => db.close()
  const store = storeOf(db, keyRange)
  return {
    list: () => store.list(),
    info: (key) => store.info(key),
    content: (key) => store.content(key),
    close: () => db.close(),
  }
}

/** The full store over an already opened database. */
function storeOf(db: IDBDatabase, keyRange: typeof IDBKeyRange): Store {
  return {
    list: () => withTx(db, ['almanacs'], 'readonly', async (tx) => {
      const all = (await req(tx.objectStore('almanacs').getAll())) as unknown[]
      return all.map(infoOf).filter((info): info is AlmanacInfo => info !== null)
        .sort((a, b) => b.changedAt - a.changedAt)
    }),

    info: (key) => withTx(db, ['almanacs'], 'readonly', async (tx) => infoOf(await req(tx.objectStore('almanacs').get(key)))),

    hasMarked: () => withTx(db, ['almanacs'], 'readonly', (tx) => new Promise<boolean>((resolve, reject) => {
      const request = tx.objectStore('almanacs').openCursor()
      request.onerror = () => reject(request.error ?? new Error('request failed'))
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) {
          resolve(false)
          return
        }
        if (isMarkedRow(cursor.value)) {
          resolve(true)
          return
        }
        cursor.continue()
      }
    })),

    create: async (content, origin, onProgress) => {
      const key = crypto.randomUUID()
      const now = Date.now()
      const info: AlmanacInfo = {
        key,
        name: text(content.manifest.name) ?? '',
        origin,
        createdAt: now,
        changedAt: now,
        revision: 1,
        exported: null,
        people: content.people.size,
        clubs: content.clubs.size,
        nations: content.nations.size,
      }
      const total = info.people + info.clubs + info.nations
      try {
        await withTx(db, ['almanacs'], 'readwrite', (tx, fail) => {
          const row: StoredRow = { key, state: 'loading', createdAt: now }
          fire(tx.objectStore('almanacs').put(row), fail)
        })
        await withTx(db, ['files'], 'readwrite', (tx, fail) => {
          fire(tx.objectStore('files').put(content.manifest, docKey(key, 'manifest', '')), fail)
        })
        let done = 0
        let reported = false
        for (const batch of batches(recordRows(content))) {
          await withTx(db, ['files', 'heads'], 'readwrite', (tx, fail) => {
            const files = tx.objectStore('files')
            const heads = tx.objectStore('heads')
            for (const row of batch) {
              fire(files.put(row.doc, docKey(key, row.folder, row.id)), fail)
              fire(heads.put(headOf(row.folder, row.id, row.doc), docKey(key, row.folder, row.id)), fail)
            }
          })
          done += batch.length
          onProgress?.(done, total)
          reported = true
        }
        for (const batch of batches(content.extras.entries())) {
          await withTx(db, ['extras'], 'readwrite', (tx, fail) => {
            const extras = tx.objectStore('extras')
            for (const [path, bytes] of batch) fire(extras.put(bytes, [key, path]), fail)
          })
          onProgress?.(done, total)
          reported = true
        }
        if (!reported) onProgress?.(0, total)
        await withTx(db, ['almanacs'], 'readwrite', (tx, fail) => {
          fire(tx.objectStore('almanacs').put(info), fail)
        })
        return info
      } catch (err) {
        await discard(db, key, keyRange)
        throw mapError(err)
      }
    },

    duplicate: async (key, name, onProgress) => {
      let source = await withTx(db, ['almanacs'], 'readonly', (tx) => loadInfo(tx.objectStore('almanacs'), key))
      for (let attempt = 0; ; attempt++) {
        const newKey = crypto.randomUUID()
        const now = Date.now()
        const nextInfo: AlmanacInfo = {
          ...source,
          key: newKey,
          name,
          origin: { type: 'copy', label: source.name },
          createdAt: now,
          changedAt: now,
          revision: 1,
          exported: null,
        }
        const total = source.people + source.clubs + source.nations
        try {
          await withTx(db, ['almanacs'], 'readwrite', (tx, fail) => {
            const row: StoredRow = { key: newKey, state: 'loading', createdAt: now }
            fire(tx.objectStore('almanacs').put(row), fail)
          })
          let done = 0
          let reported = false
          const tick = (): void => {
            onProgress?.(done, total)
            reported = true
          }
          await copyFiles(db, keyRange, key, newKey, name, (count) => {
            done += count
            tick()
          })
          await copyHeads(db, keyRange, key, newKey, tick)
          await copyExtras(db, keyRange, key, newKey, tick)
          if (!reported) tick()
          const after = await withTx(db, ['almanacs'], 'readonly', async (tx) => infoOf(await req(tx.objectStore('almanacs').get(key))))
          if (!after || after.revision !== source.revision) {
            await discard(db, newKey, keyRange)
            if (attempt === 0) {
              source = await withTx(db, ['almanacs'], 'readonly', (tx) => loadInfo(tx.objectStore('almanacs'), key))
              continue
            }
            throw new StoreError('failed', 'the almanac changed while it was copied')
          }
          await withTx(db, ['almanacs'], 'readwrite', (tx, fail) => {
            fire(tx.objectStore('almanacs').put(nextInfo), fail)
          })
          return nextInfo
        } catch (err) {
          await discard(db, newKey, keyRange)
          throw mapError(err)
        }
      }
    },

    remove: (key) => withTx(db, ['almanacs'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const row = await req(almanacs.get(key))
      if (!row) return
      if (isMarkedRow(row) && row.state === 'removed') return
      const removed: StoredRow = { key, state: 'removed' }
      fire(almanacs.put(removed), fail)
    }),

    purge: () => purgeRows(db, keyRange),

    manifest: (key) => withTx(db, ['files'], 'readonly', async (tx) => {
      const value = await req(tx.objectStore('files').get(docKey(key, 'manifest', '')))
      return isDoc(value) ? value : null
    }),

    putManifest: (key, doc) => withTx(db, ['almanacs', 'files'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const info = await loadInfo(almanacs, key)
      const name = text(doc.name)
      const next: AlmanacInfo = {
        ...info,
        ...(name === null ? {} : { name }),
        revision: info.revision + 1,
        changedAt: Date.now(),
      }
      fire(tx.objectStore('files').put(doc, docKey(key, 'manifest', '')), fail)
      fire(almanacs.put(next), fail)
    }),

    heads: (key) => withTx(db, ['heads'], 'readonly', async (tx) => {
      const store = tx.objectStore('heads')
      const peopleReq = store.getAll(folderRange(keyRange, key, 'people'))
      const clubsReq = store.getAll(folderRange(keyRange, key, 'clubs'))
      const nationsReq = store.getAll(folderRange(keyRange, key, 'nations'))
      const [people, clubs, nations] = await Promise.all([req(peopleReq), req(clubsReq), req(nationsReq)])
      return { people: people as PersonHead[], clubs: clubs as ClubHead[], nations: nations as NationHead[] }
    }),

    doc: (key, folder, id) => withTx(db, ['files'], 'readonly', async (tx) => {
      const value = await req(tx.objectStore('files').get(docKey(key, folder, id)))
      return isDoc(value) ? value : null
    }),

    put: (key, folder, id, doc) => withTx(db, ['almanacs', 'files', 'heads'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const heads = tx.objectStore('heads')
      const infoReq = almanacs.get(key)
      const existingReq = files.get(docKey(key, folder, id))
      const infoRaw = infoOf(await req(infoReq))
      const existing = await req(existingReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw
      const counts = existing === undefined ? countPatch(folder, info[folder] + 1) : undefined
      fire(files.put(doc, docKey(key, folder, id)), fail)
      fire(heads.put(headOf(folder, id, doc), docKey(key, folder, id)), fail)
      fire(almanacs.put(bumped(info, counts)), fail)
    }),

    add: (key, folder, id, doc) => withTx(db, ['almanacs', 'files', 'heads'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const heads = tx.objectStore('heads')
      const infoReq = almanacs.get(key)
      const existingReq = files.get(docKey(key, folder, id))
      const infoRaw = infoOf(await req(infoReq))
      const existing = await req(existingReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      if (existing !== undefined) throw new StoreError('exists', `the ${folder} id ${id} is already taken`)
      const info = infoRaw
      const counts = countPatch(folder, info[folder] + 1)
      fire(files.put(doc, docKey(key, folder, id)), fail)
      fire(heads.put(headOf(folder, id, doc), docKey(key, folder, id)), fail)
      fire(almanacs.put(bumped(info, counts)), fail)
    }),

    removeDoc: (key, folder, id) => withTx(db, ['almanacs', 'files', 'heads'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const heads = tx.objectStore('heads')
      const infoReq = almanacs.get(key)
      const existingReq = files.get(docKey(key, folder, id))
      const infoRaw = infoOf(await req(infoReq))
      const existing = await req(existingReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw
      if (existing !== undefined) {
        fire(files.delete(docKey(key, folder, id)), fail)
        fire(heads.delete(docKey(key, folder, id)), fail)
      }
      const counts = existing !== undefined ? countPatch(folder, Math.max(0, info[folder] - 1)) : undefined
      fire(almanacs.put(bumped(info, counts)), fail)
    }),

    putMany: (key, rows) => withTx(db, ['almanacs', 'files', 'heads'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const heads = tx.objectStore('heads')
      const infoReq = almanacs.get(key)
      const existingReqs = {
        people: files.getAllKeys(folderRange(keyRange, key, 'people')),
        clubs: files.getAllKeys(folderRange(keyRange, key, 'clubs')),
        nations: files.getAllKeys(folderRange(keyRange, key, 'nations')),
      }
      const infoRaw = infoOf(await req(infoReq))
      const existingKeys = {
        people: await req(existingReqs.people),
        clubs: await req(existingReqs.clubs),
        nations: await req(existingReqs.nations),
      }
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw
      const existing = new Set<string>()
      for (const folder of ['people', 'clubs', 'nations'] as const) {
        for (const k of existingKeys[folder]) {
          if (Array.isArray(k) && typeof k[2] === 'string') existing.add(`${folder}:${k[2]}`)
        }
      }
      const seen = new Set<string>()
      const counts = { people: info.people, clubs: info.clubs, nations: info.nations }
      for (const row of rows) {
        const marker = `${row.folder}:${row.id}`
        if (seen.has(marker)) continue
        seen.add(marker)
        if (!existing.has(marker)) counts[row.folder]++
      }
      for (const row of rows) {
        fire(files.put(row.doc, docKey(key, row.folder, row.id)), fail)
        fire(heads.put(headOf(row.folder, row.id, row.doc), docKey(key, row.folder, row.id)), fail)
      }
      fire(almanacs.put(bumped(info, counts)), fail)
    }),

    renameDoc: (key, folder, from, to) => withTx(db, ['almanacs', 'files', 'heads'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const heads = tx.objectStore('heads')
      const infoReq = almanacs.get(key)
      const toReq = files.get(docKey(key, folder, to))
      const fromReq = files.get(docKey(key, folder, from))
      const infoRaw = infoOf(await req(infoReq))
      const toExisting = await req(toReq)
      const fromRaw = await req(fromReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      if (from === to) return 0
      if (toExisting !== undefined) throw new StoreError('exists', `the ${folder} id ${to} is already taken`)
      if (!isDoc(fromRaw)) throw new StoreError('failed', `the ${folder} id ${from} does not exist`)
      const info = infoRaw
      const updates: { id: string; doc: Doc }[] = []
      if (folder === 'clubs') {
        const peopleHeads = (await req(heads.getAll(folderRange(keyRange, key, 'people')))) as PersonHead[]
        const candidates = peopleHeads.filter((h) =>
          isDoc(h) && typeof h.id === 'string' && Array.isArray(h.teams) && h.teams.includes(from))
        const docs = await Promise.all(candidates.map((h) => req(files.get(docKey(key, 'people', h.id)))))
        for (let i = 0; i < candidates.length; i++) {
          const raw = docs[i]
          if (!isDoc(raw)) continue
          const next = replaceTeam(raw, from, to)
          if (next !== raw) updates.push({ id: candidates[i].id, doc: next })
        }
      }
      fire(files.put(fromRaw, docKey(key, folder, to)), fail)
      fire(heads.put(headOf(folder, to, fromRaw), docKey(key, folder, to)), fail)
      fire(files.delete(docKey(key, folder, from)), fail)
      fire(heads.delete(docKey(key, folder, from)), fail)
      for (const update of updates) {
        fire(files.put(update.doc, docKey(key, 'people', update.id)), fail)
        fire(heads.put(personHead(update.id, update.doc), docKey(key, 'people', update.id)), fail)
      }
      fire(almanacs.put(bumped(info)), fail)
      return updates.length
    }),

    whoRefers: (key, team, trophy) => withTx(db, ['files', 'heads'], 'readonly', async (tx) => {
      const files = tx.objectStore('files')
      const all = (await req(tx.objectStore('heads').getAll(folderRange(keyRange, key, 'people')))) as PersonHead[]
      const near = all.filter((h) => h.teams.includes(team))
      const values = await Promise.all(near.map((h) => req(files.get(docKey(key, 'people', h.id)))))
      const out: { id: string; name: string; refs: Ref[] }[] = []
      for (let i = 0; i < values.length; i++) {
        const doc = values[i]
        if (!isDoc(doc)) continue
        let refs = refsOf(doc).filter((ref) => ref.team === team)
        if (trophy) refs = refs.filter((ref) => honourMatches(doc, ref, trophy))
        if (refs.length > 0) out.push({ id: near[i].id, name: near[i].name, refs })
      }
      return out
    }),

    content: async (key) => {
      for (let attempt = 0; ; attempt++) {
        const before = await withTx(db, ['almanacs'], 'readonly', (tx) => loadInfo(tx.objectStore('almanacs'), key))
        const people = new Map<string, Doc>()
        const clubs = new Map<string, Doc>()
        const nations = new Map<string, Doc>()
        const extraMap = new Map<string, Uint8Array>()
        let manifest: Doc = {}
        await eachChunk(db, 'files', keyRange, key, (keys, vals) => {
          for (let i = 0; i < keys.length; i++) {
            const k = keys[i]
            if (!Array.isArray(k) || typeof k[1] !== 'string' || typeof k[2] !== 'string') continue
            const folder = k[1]
            const id = k[2]
            const value = vals[i]
            if (folder === 'manifest' && id === '' && isDoc(value)) manifest = value
            else if (folder === 'people' && isDoc(value)) people.set(id, value)
            else if (folder === 'clubs' && isDoc(value)) clubs.set(id, value)
            else if (folder === 'nations' && isDoc(value)) nations.set(id, value)
          }
        })
        await eachChunk(db, 'extras', keyRange, key, (keys, vals) => {
          for (let i = 0; i < keys.length; i++) {
            const k = keys[i]
            if (!Array.isArray(k) || typeof k[1] !== 'string') continue
            const value = vals[i]
            if (value instanceof Uint8Array) extraMap.set(k[1], value)
          }
        })
        const after = await withTx(db, ['almanacs'], 'readonly', async (tx) => infoOf(await req(tx.objectStore('almanacs').get(key))))
        if (!after) throw new StoreError('gone', 'the almanac is gone')
        if (after.revision !== before.revision && attempt === 0) continue
        return { manifest, people, clubs, nations, extras: extraMap }
      }
    },

    markExported: (key, revision) => withTx(db, ['almanacs'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const info = await loadInfo(almanacs, key)
      const next: AlmanacInfo = { ...info, exported: { revision, at: Date.now() } }
      fire(almanacs.put(next), fail)
    }),
  }
}
