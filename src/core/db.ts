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
  create(content: AlmanacContent, origin: Origin): Promise<AlmanacInfo>
  duplicate(key: string, name: string): Promise<AlmanacInfo>
  remove(key: string): Promise<void>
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

function allRange(keyRange: typeof IDBKeyRange, key: string): IDBKeyRange {
  return keyRange.bound([key], [key, []])
}

function folderRange(keyRange: typeof IDBKeyRange, key: string, folder: Folder): IDBKeyRange {
  return keyRange.bound([key, folder], [key, folder, []])
}

async function loadInfo(almanacs: IDBObjectStore, key: string): Promise<AlmanacInfo> {
  const info = (await req(almanacs.get(key))) as AlmanacInfo | undefined
  if (!info) throw new StoreError('gone', 'the almanac is gone')
  return info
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
      const all = (await req(tx.objectStore('almanacs').getAll())) as AlmanacInfo[]
      return all.sort((a, b) => b.changedAt - a.changedAt)
    }),

    info: (key) => withTx(db, ['almanacs'], 'readonly', async (tx) => {
      const value = (await req(tx.objectStore('almanacs').get(key))) as AlmanacInfo | undefined
      return value ?? null
    }),

    create: async (content, origin) => {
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
      await withTx(db, ['almanacs', 'files', 'heads', 'extras'], 'readwrite', (tx, fail) => {
        const almanacs = tx.objectStore('almanacs')
        const files = tx.objectStore('files')
        const heads = tx.objectStore('heads')
        const extras = tx.objectStore('extras')
        fire(almanacs.put(info), fail)
        fire(files.put(content.manifest, docKey(key, 'manifest', '')), fail)
        for (const [id, doc] of content.people) {
          fire(files.put(doc, docKey(key, 'people', id)), fail)
          fire(heads.put(personHead(id, doc), docKey(key, 'people', id)), fail)
        }
        for (const [id, doc] of content.clubs) {
          fire(files.put(doc, docKey(key, 'clubs', id)), fail)
          fire(heads.put(clubHead(id, doc), docKey(key, 'clubs', id)), fail)
        }
        for (const [id, doc] of content.nations) {
          fire(files.put(doc, docKey(key, 'nations', id)), fail)
          fire(heads.put(nationHead(id, doc), docKey(key, 'nations', id)), fail)
        }
        for (const [path, bytes] of content.extras) fire(extras.put(bytes, [key, path]), fail)
      })
      return info
    },

    duplicate: (key, name) => withTx(db, ['almanacs', 'files', 'heads', 'extras'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const heads = tx.objectStore('heads')
      const extras = tx.objectStore('extras')
      const range = allRange(keyRange, key)
      const infoReq = almanacs.get(key)
      const fValsReq = files.getAll(range)
      const fKeysReq = files.getAllKeys(range)
      const hValsReq = heads.getAll(range)
      const hKeysReq = heads.getAllKeys(range)
      const eValsReq = extras.getAll(range)
      const eKeysReq = extras.getAllKeys(range)
      const [infoRaw, fVals, fKeys, hVals, hKeys, eVals, eKeys] = await Promise.all([
        req(infoReq), req(fValsReq), req(fKeysReq), req(hValsReq), req(hKeysReq), req(eValsReq), req(eKeysReq),
      ])
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw as AlmanacInfo
      const newKey = crypto.randomUUID()
      const now = Date.now()
      const nextInfo: AlmanacInfo = {
        ...info,
        key: newKey,
        name,
        origin: { type: 'copy', label: info.name },
        createdAt: now,
        changedAt: now,
        revision: 1,
        exported: null,
      }
      fire(almanacs.put(nextInfo), fail)
      for (let i = 0; i < fKeys.length; i++) {
        const k = fKeys[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string' || typeof k[2] !== 'string') continue
        const folder = k[1]
        const id = k[2]
        const value = fVals[i]
        const copy = folder === 'manifest' && id === '' && isDoc(value) ? setAt(value, ['name'], name) : value
        fire(files.put(copy, docKey(newKey, folder, id)), fail)
      }
      for (let i = 0; i < hKeys.length; i++) {
        const k = hKeys[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string' || typeof k[2] !== 'string') continue
        fire(heads.put(hVals[i], docKey(newKey, k[1], k[2])), fail)
      }
      for (let i = 0; i < eKeys.length; i++) {
        const k = eKeys[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string') continue
        fire(extras.put(eVals[i], [newKey, k[1]]), fail)
      }
      return nextInfo
    }),

    remove: (key) => withTx(db, ['almanacs', 'files', 'heads', 'extras'], 'readwrite', (tx, fail) => {
      const range = allRange(keyRange, key)
      fire(tx.objectStore('almanacs').delete(key), fail)
      fire(tx.objectStore('files').delete(range), fail)
      fire(tx.objectStore('heads').delete(range), fail)
      fire(tx.objectStore('extras').delete(range), fail)
    }),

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
      const infoRaw = await req(infoReq)
      const existing = await req(existingReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw as AlmanacInfo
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
      const infoRaw = await req(infoReq)
      const existing = await req(existingReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      if (existing !== undefined) throw new StoreError('exists', `the ${folder} id ${id} is already taken`)
      const info = infoRaw as AlmanacInfo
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
      const infoRaw = await req(infoReq)
      const existing = await req(existingReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw as AlmanacInfo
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
      const infoRaw = await req(infoReq)
      const existingKeys = {
        people: await req(existingReqs.people),
        clubs: await req(existingReqs.clubs),
        nations: await req(existingReqs.nations),
      }
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const info = infoRaw as AlmanacInfo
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
      const infoRaw = await req(infoReq)
      const toExisting = await req(toReq)
      const fromRaw = await req(fromReq)
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      if (from === to) return 0
      if (toExisting !== undefined) throw new StoreError('exists', `the ${folder} id ${to} is already taken`)
      if (!isDoc(fromRaw)) throw new StoreError('failed', `the ${folder} id ${from} does not exist`)
      const info = infoRaw as AlmanacInfo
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

    content: (key) => withTx(db, ['almanacs', 'files', 'extras'], 'readonly', async (tx) => {
      const almanacs = tx.objectStore('almanacs')
      const files = tx.objectStore('files')
      const extras = tx.objectStore('extras')
      const range = allRange(keyRange, key)
      const infoReq = almanacs.get(key)
      const fValsReq = files.getAll(range)
      const fKeysReq = files.getAllKeys(range)
      const eValsReq = extras.getAll(range)
      const eKeysReq = extras.getAllKeys(range)
      const [infoRaw, fVals, fKeys, eVals, eKeys] = await Promise.all([
        req(infoReq), req(fValsReq), req(fKeysReq), req(eValsReq), req(eKeysReq),
      ])
      if (!infoRaw) throw new StoreError('gone', 'the almanac is gone')
      const people = new Map<string, Doc>()
      const clubs = new Map<string, Doc>()
      const nations = new Map<string, Doc>()
      const extraMap = new Map<string, Uint8Array>()
      let manifest: Doc = {}
      for (let i = 0; i < fKeys.length; i++) {
        const k = fKeys[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string' || typeof k[2] !== 'string') continue
        const folder = k[1]
        const id = k[2]
        const value = fVals[i]
        if (folder === 'manifest' && id === '' && isDoc(value)) manifest = value
        else if (folder === 'people' && isDoc(value)) people.set(id, value)
        else if (folder === 'clubs' && isDoc(value)) clubs.set(id, value)
        else if (folder === 'nations' && isDoc(value)) nations.set(id, value)
      }
      for (let i = 0; i < eKeys.length; i++) {
        const k = eKeys[i]
        if (!Array.isArray(k) || typeof k[1] !== 'string') continue
        const value = eVals[i]
        if (value instanceof Uint8Array) extraMap.set(k[1], value)
      }
      return { manifest, people, clubs, nations, extras: extraMap }
    }),

    markExported: (key, revision) => withTx(db, ['almanacs'], 'readwrite', async (tx, fail) => {
      const almanacs = tx.objectStore('almanacs')
      const info = await loadInfo(almanacs, key)
      const next: AlmanacInfo = { ...info, exported: { revision, at: Date.now() } }
      fire(almanacs.put(next), fail)
    }),
  }
}
