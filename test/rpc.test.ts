import test from 'node:test'
import assert from 'node:assert/strict'

import { RpcClient, RpcError, type ImportResult, type Progress, type RpcRequest, type WorkerPort } from '../src/worker/client.ts'

class FakeWorker implements WorkerPort {
  sent: RpcRequest[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  onmessageerror: ((e: unknown) => void) | null = null

  postMessage(message: unknown): void {
    this.sent.push(message as RpcRequest)
  }

  send(data: unknown): void {
    this.onmessage?.({ data })
  }

  fail(kind: 'error' | 'messageerror' = 'error'): void {
    if (kind === 'messageerror') this.onmessageerror?.({ data: null })
    else this.onerror?.({ message: 'worker failed' })
  }
}

class FakeFactory {
  workers: FakeWorker[] = []

  create(): FakeWorker {
    const worker = new FakeWorker()
    this.workers.push(worker)
    return worker
  }
}

const result: ImportResult = {
  info: {
    key: 'k',
    name: 'Made Up Almanac',
    origin: { type: 'build', label: 'made-up.json' },
    createdAt: 1,
    changedAt: 1,
    revision: 1,
    exported: null,
    people: 0,
    clubs: 0,
    nations: 0,
  },
  skipped: [],
  from: 'build',
}

test('a call posts one request and resolves with its result', async () => {
  const worker = new FakeWorker()
  const client = new RpcClient(worker)
  const file = new File(['x'], 'made-up.json')
  const pending = client.call('importFile', { file })
  assert.equal(worker.sent.length, 1)
  assert.equal(worker.sent[0]!.id, 1)
  assert.equal(worker.sent[0]!.op, 'importFile')
  assert.deepEqual(worker.sent[0]!.args, { file })
  worker.send({ id: 1, ok: true, result })
  assert.deepEqual(await pending, result)
})

test('an error reply rejects with its code', async () => {
  const worker = new FakeWorker()
  const client = new RpcClient(worker)
  const pending = client.call('importGitHub', { repo: 'made-up/repo' })
  worker.send({ id: 1, ok: false, error: { code: 'offline', message: 'no network' } })
  await assert.rejects(pending, (err: unknown) => err instanceof RpcError && err.code === 'offline' && err.message === 'no network')
})

test('one operation runs at a time and the next waits for the reply', async () => {
  const worker = new FakeWorker()
  const client = new RpcClient(worker)
  const first = client.call('importFile', { file: new File(['x'], 'a.json') })
  const second = client.call('importGitHub', { repo: 'made-up/repo' })
  assert.equal(worker.sent.length, 1)
  assert.equal(worker.sent[0]!.id, 1)
  worker.send({ id: 1, ok: true, result })
  await first
  assert.equal(worker.sent.length, 2)
  assert.equal(worker.sent[1]!.id, 2)
  assert.equal(worker.sent[1]!.op, 'importGitHub')
  worker.send({ id: 2, ok: true, result })
  assert.deepEqual(await second, result)
})

test('progress lines reach the call they belong to and unknown messages are ignored', async () => {
  const worker = new FakeWorker()
  const client = new RpcClient(worker)
  const seen: Progress[] = []
  const pending = client.call('importGitHub', { repo: 'made-up/repo' }, (p) => seen.push(p))
  worker.send({ id: 1, progress: { stage: 'download', done: 10, total: 100 } })
  worker.send({ id: 2, progress: { stage: 'download', done: 50, total: 100 } })
  worker.send({ nonsense: true })
  assert.deepEqual(seen, [{ stage: 'download', done: 10, total: 100 }])
  worker.send({ id: 1, ok: true, result })
  assert.deepEqual(await pending, result)
  assert.equal(worker.sent.length, 1)
})

test('a worker error rejects the active and queued calls with crashed, and the next call starts a new worker', async () => {
  const factory = new FakeFactory()
  const client = new RpcClient(() => factory.create())
  const first = client.call('importGitHub', { repo: 'made-up/one' })
  const second = client.call('importGitHub', { repo: 'made-up/two' })
  assert.equal(factory.workers.length, 1)
  assert.equal(factory.workers[0]!.sent.length, 1)
  factory.workers[0]!.fail('error')
  await assert.rejects(first, (err: unknown) => err instanceof RpcError && err.code === 'crashed')
  await assert.rejects(second, (err: unknown) => err instanceof RpcError && err.code === 'crashed')
  const third = client.call('importGitHub', { repo: 'made-up/three' })
  assert.equal(factory.workers.length, 2)
  assert.equal(factory.workers[1]!.sent.length, 1)
  assert.equal(factory.workers[1]!.sent[0]!.id, 3)
  factory.workers[1]!.send({ id: 3, ok: true, result })
  assert.deepEqual(await third, result)
})

test('a worker messageerror also crashes the active call and the next call uses a new worker', async () => {
  const factory = new FakeFactory()
  const client = new RpcClient(() => factory.create())
  const pending = client.call('importGitHub', { repo: 'made-up/repo' })
  factory.workers[0]!.fail('messageerror')
  await assert.rejects(pending, (err: unknown) => err instanceof RpcError && err.code === 'crashed')
  const next = client.call('importGitHub', { repo: 'made-up/next' })
  assert.equal(factory.workers.length, 2)
  factory.workers[1]!.send({ id: 2, ok: true, result })
  assert.deepEqual(await next, result)
})

test('purge posts its message outside the request queue', async () => {
  const worker = new FakeWorker()
  const client = new RpcClient(worker)
  const pending = client.call('importGitHub', { repo: 'made-up/repo' })
  client.purge()
  assert.equal(worker.sent.length, 2)
  assert.deepEqual(worker.sent[1], { purge: true })
  worker.send({ id: 1, ok: true, result })
  await pending
})
