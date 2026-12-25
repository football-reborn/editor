// The shelf's build: reads one almanac, raises its manifest version when needed, builds the game file and never writes.
import type { ReadStore } from '../core/db.ts'
import { buildBytes, raised } from '../core/export.ts'
import type { AlmanacInfo } from '../core/types.ts'
import { nameOf } from './shelf.ts'

export type ShelfBuildOutcome =
  | { ok: true; name: string; bytes: ArrayBuffer }
  | { ok: false; code: 'gone' | 'invalid' | 'failed' }

/** Builds one almanac through an injected opener; absent or unknown gives 'gone', malformed content 'invalid'. */
export async function buildFromStore(
  open: () => Promise<ReadStore | null>,
  key: string,
): Promise<ShelfBuildOutcome> {
  let store: ReadStore | null
  try {
    store = await open()
  } catch {
    return { ok: false, code: 'failed' }
  }
  if (!store) return { ok: false, code: 'gone' }
  try {
    let content, info: AlmanacInfo | null
    try {
      info = await store.info(key)
      content = await store.content(key)
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? (err as { code: unknown }).code : null
      return { ok: false, code: code === 'gone' ? 'gone' : 'failed' }
    }
    let bytes: Uint8Array
    try {
      bytes = buildBytes(raised(content))
    } catch {
      return { ok: false, code: 'invalid' }
    }
    const name = (info && nameOf(info)) ?? ''
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    return { ok: true, name, bytes: buffer }
  } finally {
    try {
      store.close()
    } catch {
      // The database is already closed.
    }
  }
}
