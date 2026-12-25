// The open record's draft: edits show at once, the store is written 400 ms after the last change, and pending writes are flushed
// before a check, export, duplicate, rename or delete and when the record, the tab or the page goes away. The pure core takes the
// store and the timers as arguments, so the timing and the coalescing are unit-tested.
import { useCallback, useEffect, useState } from 'react'

import type { Doc, Folder } from '../core/types.ts'
import { setAt, type Path } from '../core/values.ts'
import { getStore, useAlmanacs } from './almanacs.ts'

export const DRAFT_DELAY_MS = 400

export type DraftState = 'saved' | 'saving' | 'error'

export interface DraftSink {
  put(key: string, folder: Folder, id: string, doc: Doc): Promise<void>
}

export interface DraftTimers {
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

export const browserTimers: DraftTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export interface RecordSnapshot {
  doc: Doc | null
  state: DraftState
  missing: boolean
}

interface Entry {
  key: string
  folder: Folder
  id: string
  doc: Doc
  dirty: boolean
  timer: unknown | null
  writing: Promise<void> | null
  state: DraftState
  listeners: Set<() => void>
}

const entryKey = (key: string, folder: Folder, id: string): string => `${key}\u0000${folder}\u0000${id}`

/** The draft's pure engine: one pending document per record, coalescing changes, keeping a change made during a write. */
export class DraftCore {
  #sink: DraftSink
  #timers: DraftTimers
  #delay: number
  #entries = new Map<string, Entry>()

  constructor(sink: DraftSink, timers: DraftTimers = browserTimers, delay = DRAFT_DELAY_MS) {
    this.#sink = sink
    this.#timers = timers
    this.#delay = delay
  }

  /** The entry of a record, or null when it was never loaded. */
  #entry(key: string, folder: Folder, id: string): Entry | null {
    return this.#entries.get(entryKey(key, folder, id)) ?? null
  }

  /** Puts a loaded document in the draft; a record with a pending write keeps it. */
  load(key: string, folder: Folder, id: string, doc: Doc): Doc {
    const existing = this.#entry(key, folder, id)
    if (existing && (existing.dirty || existing.writing !== null || existing.timer !== null)) return existing.doc
    if (existing) {
      existing.doc = doc
      existing.state = 'saved'
      this.#emit(existing)
      return doc
    }
    this.#entries.set(entryKey(key, folder, id), {
      key, folder, id, doc, dirty: false, timer: null, writing: null, state: 'saved', listeners: new Set(),
    })
    return doc
  }

  snapshot(key: string, folder: Folder, id: string): RecordSnapshot | null {
    const entry = this.#entry(key, folder, id)
    return entry ? { doc: entry.doc, state: entry.state, missing: false } : null
  }

  /** Applies a change at once and schedules the write. Extensions are never touched. */
  change(key: string, folder: Folder, id: string, path: Path, value: unknown): Doc | null {
    const entry = this.#entry(key, folder, id)
    if (!entry) return null
    if (path.length === 0 || path.includes('extensions')) return entry.doc
    const next = setAt(entry.doc, path, value)
    if (next === entry.doc) return entry.doc
    entry.doc = next
    entry.dirty = true
    entry.state = 'saving'
    if (entry.timer !== null) this.#timers.clearTimeout(entry.timer)
    entry.timer = this.#timers.setTimeout(() => {
      entry.timer = null
      void this.#write(entry)
    }, this.#delay)
    this.#emit(entry)
    return next
  }

  subscribe(key: string, folder: Folder, id: string, listener: () => void): () => void {
    const entry = this.#entry(key, folder, id)
    if (!entry) return () => {}
    entry.listeners.add(listener)
    return () => { entry.listeners.delete(listener) }
  }

  /** Writes the pending document of one record now. */
  async flush(key: string, folder: Folder, id: string): Promise<void> {
    const entry = this.#entry(key, folder, id)
    if (entry) await this.#flushEntry(entry)
  }

  /** Writes every pending document now; false when one could not be written. */
  async flushAll(): Promise<boolean> {
    const entries = [...this.#entries.values()]
    await Promise.all(entries.map((entry) => this.#flushEntry(entry)))
    return entries.every((entry) => entry.state !== 'error')
  }

  /** Whether a record has a change not yet written. */
  pending(key: string, folder: Folder, id: string): boolean {
    const entry = this.#entry(key, folder, id)
    return entry !== null && (entry.dirty || entry.writing !== null || entry.timer !== null)
  }

  async #flushEntry(entry: Entry): Promise<void> {
    for (let guard = 0; guard < 100; guard++) {
      if (entry.timer !== null) {
        this.#timers.clearTimeout(entry.timer)
        entry.timer = null
      }
      if (entry.writing !== null) {
        await entry.writing
        continue
      }
      if (!entry.dirty) return
      await this.#write(entry)
      if (entry.state === 'error') return
    }
  }

  #write(entry: Entry): Promise<void> {
    if (entry.timer !== null) {
      this.#timers.clearTimeout(entry.timer)
      entry.timer = null
    }
    if (entry.writing !== null) {
      const current = entry.writing
      return current.then(() => {
        if (entry.writing === null && entry.dirty) return this.#write(entry)
      })
    }
    if (!entry.dirty) return Promise.resolve()
    const doc = entry.doc
    entry.dirty = false
    entry.state = 'saving'
    this.#emit(entry)
    const run = (async () => {
      try {
        await this.#sink.put(entry.key, entry.folder, entry.id, doc)
        entry.state = entry.doc === doc && !entry.dirty ? 'saved' : 'saving'
      } catch {
        entry.dirty = true
        entry.state = 'error'
      }
      this.#emit(entry)
    })()
    entry.writing = run
    return run.finally(() => {
      if (entry.writing === run) entry.writing = null
    })
  }

  #emit(entry: Entry): void {
    for (const listener of [...entry.listeners]) listener()
  }
}

const productionCore = new DraftCore({
  put: async (key, folder, id, doc) => { await useAlmanacs.getState().putDoc(key, folder, id, doc) },
})

/** Writes every pending draft now, false when one could not be written; check, export, duplicate, rename and delete await it. */
export const flushDrafts = (): Promise<boolean> => {
  const others = [...flushers].map((flush) => flush())
  return Promise.all([productionCore.flushAll(), ...others]).then((done) => done.every(Boolean))
}

const flushers = new Set<() => Promise<boolean>>()

/** Adds a page's own pending write to flushDrafts; the function answers false when it could not write. Returns its removal. */
export const onFlush = (flush: () => Promise<boolean>): (() => void) => {
  flushers.add(flush)
  return () => { flushers.delete(flush) }
}

/** The open record: its document, its change function, whether it is saved and whether it is missing from the almanac. */
export function useRecord(key: string, folder: Folder, id: string): {
  doc: Doc | null
  change: (path: Path, value: unknown) => void
  state: DraftState
  missing: boolean
} {
  const [snap, setSnap] = useState<RecordSnapshot>({ doc: null, state: 'saved', missing: false })
  useEffect(() => {
    let live = true
    let unsubscribe = (): void => {}
    setSnap({ doc: null, state: 'saved', missing: false })
    void getStore().then((store) => store.doc(key, folder, id)).then((doc) => {
      if (!live) return
      if (doc === null) {
        setSnap({ doc: null, state: 'saved', missing: true })
        return
      }
      productionCore.load(key, folder, id, doc)
      unsubscribe = productionCore.subscribe(key, folder, id, () => {
        if (!live) return
        const next = productionCore.snapshot(key, folder, id)
        if (next) setSnap(next)
      })
      const next = productionCore.snapshot(key, folder, id)
      if (next) setSnap(next)
    }).catch(() => {
      if (live) setSnap({ doc: null, state: 'error', missing: true })
    })
    return () => {
      live = false
      unsubscribe()
      void productionCore.flush(key, folder, id)
    }
  }, [key, folder, id])
  const change = useCallback((path: Path, value: unknown) => {
    productionCore.change(key, folder, id, path, value)
  }, [key, folder, id])
  return { doc: snap.doc, change, state: snap.state, missing: snap.missing }
}

if (typeof window !== 'undefined') {
  const hide = (): void => { void flushDrafts() }
  window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hide() })
  window.addEventListener('pagehide', hide)
}
