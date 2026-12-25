// The shelf page's entry: a read-only list and a fresh build worker per open, both answering only the game's origin.
import { GAME_ORIGIN } from '../app/play.ts'
import { openExisting } from '../core/db.ts'
import type { AlmanacInfo } from '../core/types.ts'
import type { ShelfBuild, ShelfWindow } from './shelf.ts'
import { listenShelf } from './shelf.ts'

const failure = (code: string): Error & { code: string } => {
  const error = new Error(code) as Error & { code: string }
  error.code = code
  return error
}

async function list(): Promise<AlmanacInfo[]> {
  const store = await openExisting()
  if (!store) return []
  try {
    return await store.list()
  } finally {
    store.close()
  }
}

function build(key: string): Promise<ShelfBuild> {
  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./build-worker.ts', import.meta.url), { type: 'module' })
    } catch {
      reject(failure('failed'))
      return
    }
    let done = false
    const finish = (): boolean => {
      if (done) return false
      done = true
      worker.terminate()
      return true
    }
    worker.onmessage = (e: MessageEvent) => {
      if (!finish()) return
      const data = e.data as { ok?: unknown; name?: unknown; bytes?: unknown; code?: unknown } | null
      if (data && typeof data === 'object' && data.ok === true && typeof data.name === 'string' && data.bytes instanceof ArrayBuffer) {
        resolve({ name: data.name, bytes: data.bytes })
      } else if (data && typeof data === 'object' && data.ok === false) {
        const code = data.code === 'gone' || data.code === 'invalid' ? data.code : 'failed'
        reject(failure(code))
      } else {
        reject(failure('failed'))
      }
    }
    worker.onerror = () => {
      if (finish()) reject(failure('failed'))
    }
    worker.onmessageerror = () => {
      if (finish()) reject(failure('failed'))
    }
    try {
      worker.postMessage({ key })
    } catch {
      if (finish()) reject(failure('failed'))
    }
  })
}

listenShelf(window as unknown as ShelfWindow, GAME_ORIGIN, { list, build })
