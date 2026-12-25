// The RPC client of the import worker: typed operations run one at a time, a promise per call, progress lines, and errors that
// keep the core's code.
import type { AlmanacInfo, Skipped } from '../core/types.ts'

export interface ImportResult {
  info: AlmanacInfo
  skipped: Skipped[]
  from: 'files' | 'build'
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
  postMessage(message: unknown): void
  onmessage: ((e: { data: unknown }) => void) | null
}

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
  #worker: WorkerPort
  #nextId = 1
  #queue: Pending[] = []
  #active: Pending | null = null

  constructor(worker: WorkerPort) {
    this.#worker = worker
    worker.onmessage = (e) => this.#receive(e.data)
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

  #pump(): void {
    if (this.#active || this.#queue.length === 0) return
    const next = this.#queue.shift()!
    this.#active = next
    const request: RpcRequest = { id: next.id, op: next.op, args: next.args }
    this.#worker.postMessage(request)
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

/** The page's import client, starting the module worker on first use. */
export function createWorkerRpc(): RpcClient {
  return new RpcClient(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerPort)
}
