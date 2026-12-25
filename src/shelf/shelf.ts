// The shelf page's message handler: it only reads almanacs for the game and answers in the game's exact origin.
//
// Messages between the game and this page (v 1):
// - game -> shelf: { type: 'fr-shelf-list', v: 1, id }
// - shelf -> game: { type: 'fr-shelf', v: 1, id, almanacs: [{ key, name, changedAt, people, clubs, nations }] }
// - game -> shelf: { type: 'fr-shelf-open', v: 1, id, key }
// - shelf -> game: { type: 'fr-shelf-almanac', v: 1, id, name, bytes }  (bytes is an ArrayBuffer and is transferred)
// - shelf -> game: { type: 'fr-shelf-almanac', v: 1, id, error: 'gone' | 'invalid' | 'failed' }
// `id` is a non-negative safe integer and `key` is a string of 1 to 64 characters; anything malformed gets no answer.

import type { AlmanacInfo } from '../core/types.ts'

export interface ShelfParent {
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void
}

export interface ShelfMessageEvent {
  origin: string
  source: unknown
  data: unknown
}

export interface ShelfWindow extends ShelfParent {
  readonly parent: ShelfParent
  addEventListener(type: 'message', listener: (event: ShelfMessageEvent) => void): void
}

export interface ShelfAlmanac {
  key: string
  name: string
  changedAt: number
  people: number
  clubs: number
  nations: number
}

export interface ShelfBuild {
  name: string
  bytes: ArrayBuffer
}

export interface ShelfHandlers {
  list(): Promise<AlmanacInfo[]>
  build(key: string): Promise<ShelfBuild>
}

const MAX_LIST = 200
const MAX_NAME = 200
const MAX_KEY = 64

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The name an almanac is listed and sent under: its own, or its origin's label when it has none; null with neither. */
export const nameOf = (info: AlmanacInfo): string | null => {
  const own = typeof info.name === 'string' ? info.name.trim() : ''
  const label = typeof info.origin?.label === 'string' ? info.origin.label.trim() : ''
  const name = own !== '' ? own : label
  return name === '' ? null : name.slice(0, MAX_NAME)
}

const errorCode = (err: unknown): 'gone' | 'invalid' | 'failed' => {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code: unknown }).code
    if (code === 'gone' || code === 'invalid') return code
  }
  return 'failed'
}

async function answerList(win: ShelfWindow, origin: string, id: number, list: () => Promise<AlmanacInfo[]>): Promise<void> {
  let almanacs: ShelfAlmanac[] = []
  try {
    const all = await list()
    const rows: { info: AlmanacInfo; name: string }[] = []
    for (const info of all) {
      const name = nameOf(info)
      if (name !== null) rows.push({ info, name })
    }
    rows.sort((a, b) => b.info.changedAt - a.info.changedAt)
    almanacs = rows.slice(0, MAX_LIST).map(({ info, name }) => ({
      key: info.key,
      name,
      changedAt: info.changedAt,
      people: info.people,
      clubs: info.clubs,
      nations: info.nations,
    }))
  } catch {
    almanacs = []
  }
  try {
    win.parent.postMessage({ type: 'fr-shelf', v: 1, id, almanacs }, origin)
  } catch {
    // The game's window is gone.
  }
}

async function answerOpen(
  win: ShelfWindow,
  origin: string,
  id: number,
  key: string,
  build: (key: string) => Promise<ShelfBuild>,
): Promise<void> {
  try {
    const { name, bytes } = await build(key)
    if (!(bytes instanceof ArrayBuffer)) throw new Error('bytes are not an ArrayBuffer')
    try {
      win.parent.postMessage({ type: 'fr-shelf-almanac', v: 1, id, name, bytes }, origin, [bytes])
    } catch {
      // The game's window is gone.
    }
  } catch (err) {
    try {
      win.parent.postMessage({ type: 'fr-shelf-almanac', v: 1, id, error: errorCode(err) }, origin)
    } catch {
      // The game's window is gone.
    }
  }
}

/** Listens for the game's messages; a page opened on its own (its own parent) listens to nothing. */
export function listenShelf(win: ShelfWindow, origin: string, handlers: ShelfHandlers): void {
  if (win.parent === win) return
  let queue: Promise<void> = Promise.resolve()
  win.addEventListener('message', (event) => {
    if (event.origin !== origin) return
    if (event.source !== win.parent) return
    const data = event.data
    if (!isRecord(data) || data.v !== 1) return
    const id = data.id
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0) return
    if (data.type === 'fr-shelf-list') {
      void answerList(win, origin, id, handlers.list)
      return
    }
    if (data.type === 'fr-shelf-open') {
      const key = data.key
      if (typeof key !== 'string' || key.length < 1 || key.length > MAX_KEY) return
      queue = queue.then(() => answerOpen(win, origin, id, key, handlers.build)).catch(() => {})
    }
  })
}
