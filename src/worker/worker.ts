// The import worker: file, folder and GitHub imports run one at a time, read with src/core and store the almanac in IndexedDB.
import { openStore, type Store } from '../core/db.ts'
import { createGitHub } from '../core/github.ts'
import { LIMITS, ReadError, readBuild, readRepository, safePath, unzip, wanted, withoutRoot } from '../core/read.ts'
import type { Skipped } from '../core/types.ts'
import type { ImportResult, Operations, Progress, RpcRequest } from './client.ts'

let storePromise: Promise<Store> | null = null

function store(): Promise<Store> {
  storePromise ??= openStore().catch((err) => {
    storePromise = null
    throw err
  })
  return storePromise
}

function codeOf(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code: unknown }).code
    if (typeof code === 'string') return code
  }
  return 'failed'
}

function messageOf(err: unknown): string | undefined {
  return err instanceof Error ? err.message : undefined
}

function isZip(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b
}

async function importFile(file: File, progress: (p: Progress) => void): Promise<ImportResult> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  const zip = isZip(head)
  if (file.size > (zip ? LIMITS.zip : LIMITS.build)) throw new ReadError('too-large', 'the file is too large')
  progress({ stage: 'read', done: 0, total: file.size })
  const bytes = new Uint8Array(await file.arrayBuffer())
  progress({ stage: 'read', done: bytes.byteLength, total: file.size })
  if (zip) {
    const { entries, skipped } = unzip(bytes)
    const repo = readRepository(withoutRoot(entries))
    const info = await (await store()).create(repo.content, { type: 'file', label: file.name })
    return { info, skipped: [...skipped, ...repo.skipped], from: repo.from }
  }
  const content = readBuild(bytes)
  const info = await (await store()).create(content, { type: 'build', label: file.name })
  return { info, skipped: [], from: 'build' }
}

async function importFolder(files: { path: string; file: File }[], progress: (p: Progress) => void): Promise<ImportResult> {
  const entries = new Map<string, Uint8Array>()
  const skipped: Skipped[] = []
  const total = files.length
  let count = 0
  let declared = 0
  let actual = 0
  progress({ stage: 'read', done: 0, total })
  for (let i = 0; i < total; i++) {
    const item = files[i]!
    count++
    if (count > LIMITS.entries) throw new ReadError('too-large', 'too many files')
    const path = item.path
    const file = item.file
    if (!wanted(path)) continue
    if (safePath(path) === null || path.split('/').includes('__proto__')) {
      skipped.push({ path, reason: 'path' })
      continue
    }
    if (file.size > LIMITS.build) {
      skipped.push({ path, reason: 'too-large' })
      continue
    }
    if (declared + file.size > LIMITS.unpacked) throw new ReadError('too-large', 'the folder is too large')
    declared += file.size
    const bytes = new Uint8Array(await file.arrayBuffer())
    actual += bytes.byteLength
    if (actual > LIMITS.unpacked) throw new ReadError('too-large', 'the folder is too large')
    entries.set(path, bytes)
    if ((i & 63) === 0) progress({ stage: 'read', done: i + 1, total })
  }
  progress({ stage: 'read', done: total, total })
  const repo = readRepository(withoutRoot(entries))
  const label = files[0]?.path.split('/')[0] || 'folder'
  const info = await (await store()).create(repo.content, { type: 'file', label })
  return { info, skipped: [...skipped, ...repo.skipped], from: repo.from }
}

async function importGitHub(repo: string, progress: (p: Progress) => void): Promise<ImportResult> {
  const github = createGitHub()
  const { bytes, version } = await github.download(repo, (received, total) => {
    progress({ stage: 'download', done: received, total })
  })
  const content = readBuild(bytes)
  const info = await (await store()).create(content, { type: 'github', label: `${repo} ${version}` })
  return { info, skipped: [], from: 'build' }
}

type Handler = (args: unknown, progress: (p: Progress) => void) => Promise<unknown>

const TABLE: Record<keyof Operations, Handler> = {
  importFile: (args, progress) => importFile((args as Operations['importFile']['args']).file, progress),
  importFolder: (args, progress) => importFolder((args as Operations['importFolder']['args']).files, progress),
  importGitHub: (args, progress) => importGitHub((args as Operations['importGitHub']['args']).repo, progress),
}

function handlerOf(op: string): Handler | null {
  return Object.hasOwn(TABLE, op) ? TABLE[op as keyof Operations] : null
}

const scope = globalThis as unknown as {
  onmessage: ((e: { data: unknown }) => void) | null
  postMessage(message: unknown): void
}

let queue: Promise<void> = Promise.resolve()

scope.onmessage = (e) => {
  const data = e.data as Partial<RpcRequest> | null
  if (!data || typeof data !== 'object' || typeof data.id !== 'number' || typeof data.op !== 'string') return
  const id = data.id
  const op = data.op
  const args = data.args
  queue = queue.then(async () => {
    const progress = (p: Progress) => scope.postMessage({ id, progress: p })
    const handler = handlerOf(op)
    try {
      if (!handler) throw new Error(`unknown operation ${op}`)
      const result = await handler(args, progress)
      scope.postMessage({ id, ok: true, result })
    } catch (err) {
      scope.postMessage({ id, ok: false, error: { code: codeOf(err), message: messageOf(err) } })
    }
  })
}
