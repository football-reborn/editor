// The almanacs kept in this browser: the one Store, the list, the open almanac's info and heads held in memory, the actions that
// wrap the store's changes, the worker imports, and the BroadcastChannel that tells other tabs to reload.
import { create } from 'zustand'

import { StoreError, openStore, type Store } from '../core/db.ts'
import { clubHead, nationHead, personHead } from '../core/heads.ts'
import type { AlmanacContent, AlmanacInfo, Doc, Folder, Heads, Skipped } from '../core/types.ts'
import {
  createWorkerRpc,
  type CheckResult,
  type ExportBuildResult,
  type ExportZipResult,
  type ImportResult,
  type Progress,
  type PublishResult,
  type RpcClient,
} from '../worker/client.ts'
import { flushDrafts } from './draft.ts'

export const CHANNEL = 'almanac-editor'

export interface NewAlmanacInput {
  name: string
  description: string
  year: number
  licence: string
  authors: string
  language: string
}

export type ExportState = 'none' | 'changed' | 'clean'

/**
 * Whether the almanac has changes not exported: never exported with a change since it was created or opened, changed since the
 * last export, or clean. A new, imported or copied almanac starts at revision 1 with no export, so revision 1 is untouched.
 */
export function exportState(info: Pick<AlmanacInfo, 'revision' | 'exported'>): ExportState {
  if (info.exported === null) return info.revision === 1 ? 'clean' : 'none'
  return info.revision > info.exported.revision ? 'changed' : 'clean'
}

/** Whether the format takes `year` as an almanac's year. */
export const isAlmanacYear = (year: number | undefined): year is number => year !== undefined && year >= 1850 && year <= 2200

/** The manifest a new almanac is created with: the format's version and kind, the name, and only the filled fields. */
export function newManifest(input: NewAlmanacInput): Doc {
  const manifest: Doc = { formatVersion: '1.1', kind: 'almanac', name: input.name.trim(), year: input.year }
  const description = input.description.trim()
  if (description !== '') manifest.description = description
  const licence = input.licence.trim()
  if (licence !== '') manifest.license = licence
  const authors = input.authors.split('\n').map((line) => line.trim()).filter((line) => line !== '')
  if (authors.length > 0) manifest.authors = authors
  const language = input.language.trim()
  if (language !== '') manifest.language = language
  return manifest
}

/** An empty almanac's content around its manifest. */
export function emptyContent(manifest: Doc): AlmanacContent {
  return { manifest, people: new Map(), clubs: new Map(), nations: new Map(), extras: new Map() }
}

/** The code an error carries, or `failed`. */
export function errorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code: unknown }).code
    if (typeof code === 'string') return code
  }
  return 'failed'
}

export function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function replaceIn<T extends { id: string }>(list: readonly T[], id: string, head: T): T[] {
  const index = list.findIndex((item) => item.id === id)
  if (index < 0) return [...list, head]
  const copy = list.slice()
  copy[index] = head
  return copy
}

/** The heads with one record's head replaced, or added at the end when it is new. */
export function withDoc(heads: Heads, folder: Folder, id: string, doc: Doc): Heads {
  if (folder === 'people') return { ...heads, people: replaceIn(heads.people, id, personHead(id, doc)) }
  if (folder === 'clubs') return { ...heads, clubs: replaceIn(heads.clubs, id, clubHead(id, doc)) }
  return { ...heads, nations: replaceIn(heads.nations, id, nationHead(id, doc)) }
}

/** The heads with one record's head removed. */
export function withoutDoc(heads: Heads, folder: Folder, id: string): Heads {
  if (folder === 'people') return { ...heads, people: heads.people.filter((head) => head.id !== id) }
  if (folder === 'clubs') return { ...heads, clubs: heads.clubs.filter((head) => head.id !== id) }
  return { ...heads, nations: heads.nations.filter((head) => head.id !== id) }
}

/** The heads after several records were written. */
export function withMany(heads: Heads, rows: { folder: Folder; id: string; doc: Doc }[]): Heads {
  let next = heads
  for (const row of rows) next = withDoc(next, row.folder, row.id, row.doc)
  return next
}

/** The heads after a record was renamed: the club's head and the people that refer to it, or the renamed head alone. */
export function renameInHeads(heads: Heads, folder: Folder, from: string, to: string): Heads {
  if (from === to) return heads
  if (folder === 'clubs') {
    return {
      people: heads.people.map((head) => {
        if (head.mainClub !== from && !head.teams.includes(from)) return head
        return {
          ...head,
          mainClub: head.mainClub === from ? to : head.mainClub,
          teams: [...new Set(head.teams.map((team) => (team === from ? to : team)))],
        }
      }),
      clubs: heads.clubs.map((head) => (head.id === from ? { ...head, id: to } : head)),
      nations: heads.nations,
    }
  }
  if (folder === 'people') return { ...heads, people: heads.people.map((head) => (head.id === from ? { ...head, id: to } : head)) }
  return { ...heads, nations: heads.nations.map((head) => (head.id === from ? { ...head, id: to } : head)) }
}

let storePromise: Promise<Store> | null = null

export function getStore(): Promise<Store> {
  if (!hasIndexedDb()) return Promise.reject(new StoreError('failed', 'IndexedDB is not available'))
  storePromise ??= openStore().catch((err) => {
    storePromise = null
    throw err
  })
  return storePromise
}

let rpc: RpcClient | null = null

function worker(): RpcClient {
  rpc ??= createWorkerRpc()
  return rpc
}

let channel: BroadcastChannel | null = null
let pendingReload = false

function reloadWhenVisible(): void {
  pendingReload = false
  void useAlmanacs.getState().reload()
}

function onVisibilityChange(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible' && pendingReload) reloadWhenVisible()
}

function listen(): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined' || channel) return
  channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      pendingReload = true
      return
    }
    reloadWhenVisible()
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
}

function announce(): void {
  listen()
  channel?.postMessage({ type: 'changed' })
}

let persistAsked = false

function askPersistOnce(): void {
  if (persistAsked) return
  persistAsked = true
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined
    if (storage && typeof storage.persist === 'function') void storage.persist().catch(() => {})
  } catch {
    // storage refused
  }
}

export interface Almanacs {
  /** Whether the browser has IndexedDB. */
  supported: boolean
  /** The almanacs, the last changed first; null until read. */
  list: AlmanacInfo[] | null
  /** The code of the list's error, or null. */
  listError: string | null
  /** The open almanac's key, info and heads, kept while the key is the same. */
  openKey: string | null
  openInfo: AlmanacInfo | null
  openHeads: Heads | null
  openError: string | null
  /** Grows when the open almanac's info was reread from the store, so the Manifest screen rereads its document. */
  openSync: number
  load(): Promise<void>
  reload(): Promise<void>
  open(key: string): Promise<void>
  close(): void
  createNew(input: NewAlmanacInput): Promise<AlmanacInfo>
  remove(key: string): Promise<void>
  duplicate(key: string, name: string, onProgress?: (progress: Progress) => void): Promise<AlmanacInfo>
  rename(key: string, name: string): Promise<AlmanacInfo>
  markExported(key: string, revision: number): Promise<void>
  putDoc(key: string, folder: Folder, id: string, doc: Doc): Promise<void>
  addDoc(key: string, folder: Folder, id: string, doc: Doc): Promise<void>
  removeDoc(key: string, folder: Folder, id: string): Promise<void>
  putManifest(key: string, doc: Doc): Promise<void>
  putMany(key: string, rows: { folder: Folder; id: string; doc: Doc }[]): Promise<void>
  renameDoc(key: string, folder: Folder, from: string, to: string): Promise<number>
  importFile(file: File, onProgress?: (progress: Progress) => void): Promise<ImportResult>
  importFolder(files: { path: string; file: File }[], onProgress?: (progress: Progress) => void): Promise<ImportResult>
  importGitHub(repo: string, onProgress?: (progress: Progress) => void): Promise<ImportResult>
  check(key: string, onProgress?: (progress: Progress) => void): Promise<CheckResult>
  exportZip(key: string, withBuild: boolean, onProgress?: (progress: Progress) => void): Promise<ExportZipResult>
  exportBuild(key: string, onProgress?: (progress: Progress) => void): Promise<ExportBuildResult>
  publish(key: string, token: string, repo: string, branch: string, tag: string, onProgress?: (progress: Progress) => void): Promise<PublishResult>
}

export const useAlmanacs = create<Almanacs>((set, get) => {
  const setInfo = (info: AlmanacInfo): void => {
    const list = get().list
    const rest = list ? list.filter((item) => item.key !== info.key) : []
    const nextList = [info, ...rest].sort((a, b) => b.changedAt - a.changedAt)
    set({ list: nextList, ...(get().openKey === info.key ? { openInfo: info } : {}) })
  }

  const refreshList = async (): Promise<void> => {
    try {
      const list = await (await getStore()).list()
      set({ list, listError: null })
    } catch (err) {
      set({ list: get().list ?? [], listError: errorCode(err) })
    }
  }

  const updateInfo = async (key: string): Promise<AlmanacInfo | null> => {
    const info = await (await getStore()).info(key)
    if (info) setInfo(info)
    return info
  }

  const openHeads = (): Heads | null => {
    const current = get()
    return current.openKey ? current.openHeads : null
  }

  const patchHeads = (heads: Heads): void => {
    if (get().openHeads !== null) set({ openHeads: heads })
  }

  return {
    supported: hasIndexedDb(),
    list: null,
    listError: null,
    openKey: null,
    openInfo: null,
    openHeads: null,
    openError: null,
    openSync: 0,

    async load() {
      if (!get().supported) {
        set({ list: [], listError: null })
        return
      }
      listen()
      try {
        const store = await getStore()
        if (await store.hasMarked()) worker().purge()
      } catch {
        // The list read below reports the store's error.
      }
      await refreshList()
    },

    async reload() {
      if (!get().supported) return
      await refreshList()
      const key = get().openKey
      if (!key) return
      try {
        const store = await getStore()
        const [info, heads] = await Promise.all([store.info(key), store.heads(key)])
        if (get().openKey !== key) return
        if (!info) set({ openInfo: null, openHeads: null, openError: 'gone', openSync: get().openSync + 1 })
        else set({ openInfo: info, openHeads: heads, openError: null, openSync: get().openSync + 1 })
      } catch (err) {
        if (get().openKey === key) set({ openError: errorCode(err) })
      }
    },

    async open(key) {
      listen()
      const current = get()
      if (current.openKey === key && current.openInfo && current.openHeads) return
      set({ openKey: key, openInfo: null, openHeads: null, openError: null })
      try {
        const store = await getStore()
        const [info, heads] = await Promise.all([store.info(key), store.heads(key)])
        if (get().openKey !== key) return
        if (!info) set({ openInfo: null, openHeads: null, openError: 'gone' })
        else set({ openInfo: info, openHeads: heads, openError: null })
      } catch (err) {
        if (get().openKey === key) set({ openError: errorCode(err) })
      }
    },

    close: () => set({ openKey: null, openInfo: null, openHeads: null, openError: null }),

    async createNew(input) {
      const manifest = newManifest(input)
      const info = await (await getStore()).create(emptyContent(manifest), { type: 'new', label: input.name.trim() })
      askPersistOnce()
      await refreshList()
      announce()
      return info
    },

    async remove(key) {
      await flushDrafts()
      await (await getStore()).remove(key)
      if (get().openKey === key) set({ openKey: null, openInfo: null, openHeads: null, openError: null })
      await refreshList()
      worker().purge()
      announce()
    },

    async duplicate(key, name, onProgress) {
      await flushDrafts()
      const info = await worker().call('duplicate', { key, name }, onProgress)
      await refreshList()
      announce()
      return info
    },

    async rename(key, name) {
      await flushDrafts()
      const store = await getStore()
      const manifest = await store.manifest(key)
      if (!manifest) throw new StoreError('gone', 'the almanac is gone')
      await store.putManifest(key, { ...manifest, name })
      const info = await updateInfo(key)
      if (!info) throw new StoreError('gone', 'the almanac is gone')
      announce()
      return info
    },

    async markExported(key, revision) {
      await (await getStore()).markExported(key, revision)
      await updateInfo(key)
      announce()
    },

    async putDoc(key, folder, id, doc) {
      await (await getStore()).put(key, folder, id, doc)
      await updateInfo(key)
      if (get().openKey === key && openHeads()) patchHeads(withDoc(openHeads()!, folder, id, doc))
      announce()
    },

    async addDoc(key, folder, id, doc) {
      await (await getStore()).add(key, folder, id, doc)
      await updateInfo(key)
      if (get().openKey === key && openHeads()) patchHeads(withDoc(openHeads()!, folder, id, doc))
      announce()
    },

    async removeDoc(key, folder, id) {
      await flushDrafts()
      await (await getStore()).removeDoc(key, folder, id)
      await updateInfo(key)
      if (get().openKey === key && openHeads()) patchHeads(withoutDoc(openHeads()!, folder, id))
      announce()
    },

    async putManifest(key, doc) {
      await (await getStore()).putManifest(key, doc)
      await updateInfo(key)
      announce()
    },

    async putMany(key, rows) {
      await (await getStore()).putMany(key, rows)
      await updateInfo(key)
      if (get().openKey === key && openHeads()) patchHeads(withMany(openHeads()!, rows))
      announce()
    },

    async renameDoc(key, folder, from, to) {
      await flushDrafts()
      const count = await (await getStore()).renameDoc(key, folder, from, to)
      await updateInfo(key)
      if (get().openKey === key && openHeads()) patchHeads(renameInHeads(openHeads()!, folder, from, to))
      announce()
      return count
    },

    async importFile(file, onProgress) {
      const result = await worker().call('importFile', { file }, onProgress)
      askPersistOnce()
      await refreshList()
      announce()
      return result
    },

    async importFolder(files, onProgress) {
      const result = await worker().call('importFolder', { files }, onProgress)
      askPersistOnce()
      await refreshList()
      announce()
      return result
    },

    async importGitHub(repo, onProgress) {
      const result = await worker().call('importGitHub', { repo }, onProgress)
      askPersistOnce()
      await refreshList()
      announce()
      return result
    },

    async check(key, onProgress) {
      const result = await worker().call('check', { key }, onProgress)
      await get().reload()
      announce()
      return result
    },

    async exportZip(key, withBuild, onProgress) {
      const result = await worker().call('exportZip', { key, withBuild }, onProgress)
      await get().reload()
      announce()
      return result
    },

    async exportBuild(key, onProgress) {
      const result = await worker().call('exportBuild', { key }, onProgress)
      await get().reload()
      announce()
      return result
    },

    async publish(key, token, repo, branch, tag, onProgress) {
      const result = await worker().call('publish', { key, token, repo, branch, tag }, onProgress)
      await get().markExported(key, result.revision)
      return result
    },
  }
})

/** The skipped files the open sheet lists, first 200 and the total. */
export function skippedPage(skipped: readonly Skipped[]): { rows: Skipped[]; total: number; more: boolean } {
  return { rows: skipped.slice(0, 200), total: skipped.length, more: skipped.length > 200 }
}
