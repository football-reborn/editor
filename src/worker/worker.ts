// The worker: imports, checks and exports run one at a time, reading with src/core and storing almanacs in IndexedDB.
import { openStore, type Store } from '../core/db.ts'
import { buildBytes, checkContent, raised, repositoryFiles, repositoryZip, zipName } from '../core/export.ts'
import { createGitHub } from '../core/github.ts'
import { publish } from '../core/publish.ts'
import { LIMITS, ReadError, readBuild, readRepository, safePath, unzip, wanted, withoutRoot } from '../core/read.ts'
import type { AlmanacContent, AlmanacInfo, Skipped } from '../core/types.ts'
import { text } from '../core/values.ts'
import type {
  CheckResult, ExportBuildResult, ExportZipResult, ImportResult, Operations, Progress, PublishResult, RpcRequest,
} from './client.ts'

const MAX_REFUSALS = 5000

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

const saving = (progress: (p: Progress) => void) => (done: number, total: number): void => {
  progress({ stage: 'saving', done, total })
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
    const info = await (await store()).create(repo.content, { type: 'file', label: file.name }, saving(progress))
    return { info, skipped: [...skipped, ...repo.skipped], from: repo.from }
  }
  const content = readBuild(bytes)
  const info = await (await store()).create(content, { type: 'build', label: file.name }, saving(progress))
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
  const info = await (await store()).create(repo.content, { type: 'file', label }, saving(progress))
  return { info, skipped: [...skipped, ...repo.skipped], from: repo.from }
}

async function importGitHub(repo: string, progress: (p: Progress) => void): Promise<ImportResult> {
  const github = createGitHub()
  const { bytes, version } = await github.download(repo, (received) => {
    progress({ stage: 'download', done: received, total: null })
  })
  const content = readBuild(bytes)
  const info = await (await store()).create(content, { type: 'github', label: version === null ? repo : `${repo} ${version}` }, saving(progress))
  return { info, skipped: [], from: 'build' }
}

async function duplicateAlmanac(key: string, name: string, progress: (p: Progress) => void): Promise<AlmanacInfo> {
  return (await store()).duplicate(key, name, saving(progress))
}

/** Reads the almanac once, raising its stored manifest's formatVersion first when its fields need a later minor. */
async function readContent(key: string, progress: (p: Progress) => void): Promise<{ content: AlmanacContent; revision: number }> {
  progress({ stage: 'reading', done: 0, total: null })
  const almanacStore = await store()
  // the revision is read before the content: a change made in between leaves the export older than the almanac, never newer
  let revision = (await almanacStore.info(key))?.revision ?? 0
  const content = await almanacStore.content(key)
  const total = 1 + content.people.size + content.clubs.size + content.nations.size
  progress({ stage: 'reading', done: total, total })
  const next = raised(content)
  if (next !== content) {
    progress({ stage: 'writing', done: 0, total: 1 })
    await almanacStore.putManifest(key, next.manifest)
    content.manifest = next.manifest
    revision += 1
    progress({ stage: 'writing', done: 1, total: 1 })
  }
  return { content, revision }
}

function nameOf(content: AlmanacContent): string {
  return text(content.manifest.name) ?? ''
}

async function checkAlmanac(key: string, progress: (p: Progress) => void): Promise<CheckResult> {
  const { content, revision } = await readContent(key, progress)
  progress({ stage: 'checking', done: 0, total: 1 })
  const result = checkContent(content)
  progress({ stage: 'checking', done: 1, total: 1 })
  return {
    revision,
    refusals: result.refusals.slice(0, MAX_REFUSALS),
    total: result.refusals.length,
    notes: result.notes,
    sizes: result.sizes,
    version: result.version,
  }
}

async function exportZipAlmanac(key: string, withBuild: boolean, progress: (p: Progress) => void): Promise<ExportZipResult> {
  const { content, revision } = await readContent(key, progress)
  progress({ stage: 'checking', done: 0, total: 1 })
  const check = checkContent(content)
  progress({ stage: 'checking', done: 1, total: 1 })
  const folder = zipName(nameOf(content))
  progress({ stage: 'writing', done: 0, total: 1 })
  const bytes = repositoryZip(content, folder, withBuild && check.refusals.length === 0)
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/zip' })
  progress({ stage: 'writing', done: 1, total: 1 })
  return { blob, revision, name: `${folder}.zip` }
}

async function exportBuildAlmanac(key: string, progress: (p: Progress) => void): Promise<ExportBuildResult> {
  const { content, revision } = await readContent(key, progress)
  progress({ stage: 'checking', done: 0, total: 1 })
  const check = checkContent(content)
  progress({ stage: 'checking', done: 1, total: 1 })
  if (check.refusals.length > 0) {
    const error = new Error('the almanac has refusals') as Error & { code: string }
    error.code = 'refused'
    throw error
  }
  const folder = zipName(nameOf(content))
  progress({ stage: 'writing', done: 0, total: 1 })
  const bytes = buildBytes(content)
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  progress({ stage: 'writing', done: 1, total: 1 })
  return { bytes: buffer, revision, name: `${folder}.json` }
}

async function publishAlmanac(
  args: Operations['publish']['args'],
  progress: (p: Progress) => void,
): Promise<PublishResult> {
  const { content, revision } = await readContent(args.key, progress)
  progress({ stage: 'checking', done: 0, total: 1 })
  const check = checkContent(content)
  progress({ stage: 'checking', done: 1, total: 1 })
  if (check.refusals.length > 0) {
    const error = new Error('the almanac has refusals') as Error & { code: string }
    error.code = 'refused'
    throw error
  }
  const files = repositoryFiles(content)
  const result = await publish({
    token: args.token,
    repo: args.repo,
    branch: args.branch,
    files,
    tag: args.tag,
    onProgress: (p) => progress(p),
  })
  return { commit: result.commit, url: result.url, revision }
}

type Handler = (args: unknown, progress: (p: Progress) => void) => Promise<unknown>

const TABLE: Record<keyof Operations, Handler> = {
  importFile: (args, progress) => importFile((args as Operations['importFile']['args']).file, progress),
  importFolder: (args, progress) => importFolder((args as Operations['importFolder']['args']).files, progress),
  importGitHub: (args, progress) => importGitHub((args as Operations['importGitHub']['args']).repo, progress),
  duplicate: (args, progress) => {
    const request = args as Operations['duplicate']['args']
    return duplicateAlmanac(request.key, request.name, progress)
  },
  check: (args, progress) => checkAlmanac((args as Operations['check']['args']).key, progress),
  exportZip: (args, progress) => {
    const request = args as Operations['exportZip']['args']
    return exportZipAlmanac(request.key, request.withBuild, progress)
  },
  exportBuild: (args, progress) => exportBuildAlmanac((args as Operations['exportBuild']['args']).key, progress),
  publish: (args, progress) => publishAlmanac(args as Operations['publish']['args'], progress),
}

function handlerOf(op: string): Handler | null {
  return Object.hasOwn(TABLE, op) ? TABLE[op as keyof Operations] : null
}

function transferOf(result: unknown): Transferable[] {
  if (!result || typeof result !== 'object' || !('bytes' in result)) return []
  const bytes = (result as { bytes?: unknown }).bytes
  return bytes instanceof ArrayBuffer ? [bytes] : []
}

const scope = globalThis as unknown as {
  onmessage: ((e: { data: unknown }) => void) | null
  postMessage(message: unknown, transfer?: Transferable[]): void
}

let queue: Promise<void> = Promise.resolve()

scope.onmessage = (e) => {
  const data = e.data as (Partial<RpcRequest> & { purge?: unknown }) | null
  if (data && typeof data === 'object' && data.purge === true) {
    void store().then((s) => s.purge()).catch(() => {})
    return
  }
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
      scope.postMessage({ id, ok: true, result }, transferOf(result))
    } catch (err) {
      scope.postMessage({ id, ok: false, error: { code: codeOf(err), message: messageOf(err) } })
    }
  })
}
