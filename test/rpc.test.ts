import test from 'node:test'
import assert from 'node:assert/strict'

import { RpcClient, RpcError, type ImportResult, type Progress, type RpcRequest, type WorkerPort } from '../src/worker/client.ts'

class FakeWorker implements WorkerPort {
  sent: RpcRequest[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null

  postMessage(message: unknown): void {
    this.sent.push(message as RpcRequest)
  }

  send(data: unknown): void {
    this.onmessage?.({ data })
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
