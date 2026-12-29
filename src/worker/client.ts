// The RPC client of the worker: typed operations run one at a time, a promise per call, progress lines, errors that keep
// the core's code, and a fresh worker after one crashes.
import type { Note, Refusal, SizeReport } from '../core/format.ts'
import type { AlmanacInfo, Skipped } from '../core/types.ts'

export interface ImportResult {
  info: AlmanacInfo
  skipped: Skipped[]
  from: 'files' | 'build'
}

export interface CheckResult {
  revision: number
  refusals: Refusal[]
  total: number
  notes: Note[]
  sizes: SizeReport
  version: string
}

export interface ExportZipResult {
  blob: Blob
  revision: number
  name: string
}

export interface ExportBuildResult {
  bytes: ArrayBuffer
  revision: number
  name: string
}

export interface PublishResult {
  commit: string
  url: string
  revision: number
}

export interface Progress {
  stage: string
  done: number
  total: number | null
}

export interface Operations {
  importFile: { args: { file: File }; result: ImportResult }
  importFolder: { args: { files: { path: string; file: File }[] }; result: ImportResult }
  importGitHub: { args: { repo: string }; result: ImportResult }
  duplicate: { args: { key: string; name: string }; result: AlmanacInfo }
  check: { args: { key: string }; result: CheckResult }
  exportZip: { args: { key: string; withBuild: boolean }; result: ExportZipResult }
  exportBuild: { args: { key: string }; result: ExportBuildResult }
  publish: { args: { key: string; token: string; repo: string; branch: string; tag: string }; result: PublishResult }
}

export type Operation = keyof Operations

export interface RpcRequest {
  id: number
  op: string
  args: unknown
}

export interface RpcErrorBody {
  code: string
  message?: string
}

export type RpcReply =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: RpcErrorBody }

export interface RpcProgress {
  id: number
  progress: Progress
}

/** The part of a Worker the client uses, so tests can stand in a host. */
export interface WorkerPort {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((e: { data: unknown }) => void) | null
  onerror?: ((e: unknown) => void) | null
  onmessageerror?: ((e: unknown) => void) | null
}

export type WorkerFactory = () => WorkerPort

/** A call the worker answered with an error; `code` is the code the core raised. */
export class RpcError extends Error {
  readonly code: string

  constructor(code: string, message?: string) {
    super(message ?? code)
    this.name = 'RpcError'
    this.code = code
  }
}

interface Pending {
  id: number
  op: string
  args: unknown
  resolve: (value: unknown) => void
  reject: (error: RpcError) => void
  onProgress?: (progress: Progress) => void
}

function isProgress(value: unknown): value is Progress {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return typeof p.stage === 'string' && typeof p.done === 'number' && (typeof p.total === 'number' || p.total === null)
}

export class RpcClient {
  #factory: WorkerFactory
  #worker: WorkerPort | null = null
  #nextId = 1
  #queue: Pending[] = []
  #active: Pending | null = null

  constructor(worker: WorkerPort | WorkerFactory) {
    this.#factory = typeof worker === 'function' ? worker : () => worker
    this.#connect()
  }

  purge(): void {
    try {
      this.#connect().postMessage({ purge: true })
    } catch {
      // The purge is best effort.
    }
  }

  call<K extends Operation>(
    op: K,
    args: Operations[K]['args'],
    onProgress?: (progress: Progress) => void,
  ): Promise<Operations[K]['result']> {
    return new Promise<Operations[K]['result']>((resolve, reject) => {
      const pending: Pending = {
        id: this.#nextId++,
        op,
        args,
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      }
      this.#queue.push(pending)
      this.#pump()
    })
  }

  #connect(): WorkerPort {
    if (this.#worker) return this.#worker
    const worker = this.#factory()
    this.#worker = worker
    worker.onmessage = (e) => this.#receive(e.data)
    worker.onerror = () => this.#crash()
    worker.onmessageerror = () => this.#crash()
    return worker
  }

  #crash(): void {
    const active = this.#active
    const queued = this.#queue
    const worker = this.#worker
    this.#active = null
    this.#queue = []
    this.#worker = null
    if (worker) {
      worker.onmessage = null
      worker.onerror = null
      worker.onmessageerror = null
    }
    const error = new RpcError('crashed', 'the worker stopped')
    active?.reject(error)
    for (const pending of queued) pending.reject(new RpcError('crashed', 'the worker stopped'))
  }

  #pump(): void {
    if (this.#active || this.#queue.length === 0) return
    const next = this.#queue.shift()!
    this.#active = next
    const request: RpcRequest = { id: next.id, op: next.op, args: next.args }
    try {
      this.#connect().postMessage(request)
    } catch {
      this.#crash()
    }
  }

  #receive(data: unknown): void {
    if (!data || typeof data !== 'object') return
    const message = data as { id?: unknown; ok?: unknown; progress?: unknown; result?: unknown; error?: unknown }
    if (typeof message.id !== 'number') return
    if ('progress' in message) {
      if (this.#active?.id === message.id && isProgress(message.progress)) this.#active.onProgress?.(message.progress)
      return
    }
    if (typeof message.ok !== 'boolean') return
    const active = this.#active
    if (!active || active.id !== message.id) return
    this.#active = null
    if (message.ok) {
      active.resolve(message.result)
    } else {
      const error = message.error && typeof message.error === 'object' ? message.error as RpcErrorBody : null
      const code = error && typeof error.code === 'string' ? error.code : 'failed'
      active.reject(new RpcError(code, error?.message))
    }
    this.#pump()
  }
}

/** The page's worker client, starting the module worker on first use and a fresh one after a crash. */
export function createWorkerRpc(): RpcClient {
  return new RpcClient(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerPort)
}
