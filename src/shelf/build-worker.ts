// The shelf's build worker: one request { key }, one answer { ok: true, name, bytes } or { ok: false, code }.
import { openExisting } from '../core/db.ts'
import { buildFromStore } from './build.ts'

const scope = globalThis as unknown as {
  onmessage: ((e: { data: unknown }) => void) | null
  postMessage(message: unknown, transfer?: Transferable[]): void
}

scope.onmessage = (e) => {
  const data = e.data as { key?: unknown } | null
  const key = data && typeof data === 'object' && typeof data.key === 'string' ? data.key : ''
  if (key === '') {
    scope.postMessage({ ok: false, code: 'failed' })
    return
  }
  void buildFromStore(() => openExisting(), key).then((result) => {
    if (result.ok) scope.postMessage(result, [result.bytes])
    else scope.postMessage(result)
  }).catch(() => {
    scope.postMessage({ ok: false, code: 'failed' })
  })
}
