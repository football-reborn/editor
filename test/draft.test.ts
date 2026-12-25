import test from 'node:test'
import assert from 'node:assert/strict'

import { DRAFT_DELAY_MS, DraftCore, flushDrafts, onFlush, type DraftSink, type DraftTimers } from '../src/stores/draft.ts'
import type { Doc, Folder } from '../src/core/types.ts'

const tick = async (n = 1): Promise<void> => { for (let i = 0; i < n; i++) await Promise.resolve() }

class FakeTimers implements DraftTimers {
  now = 0
  seq = 0
  tasks = new Map<number, { at: number; fn: () => void }>()

  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.seq
    this.tasks.set(id, { at: this.now + ms, fn })
    return id
  }

  clearTimeout(handle: unknown): void {
    this.tasks.delete(handle as number)
  }

  advance(ms: number): void {
    this.now += ms
    for (;;) {
      const due = [...this.tasks.entries()].filter(([, task]) => task.at <= this.now).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      this.tasks.delete(due[0])
      due[1].fn()
    }
  }
}

interface Write { key: string; folder: Folder; id: string; doc: Doc }

class FakeSink implements DraftSink {
  writes: Write[] = []
  gate: Promise<void> | null = null
  failNext = false

  async put(key: string, folder: Folder, id: string, doc: Doc): Promise<void> {
    if (this.gate) await this.gate
    if (this.failNext) {
      this.failNext = false
      throw new Error('store failed')
    }
    this.writes.push({ key, folder, id, doc })
  }
}

test('a change shows at once and is written once, 400 ms after the last change', async () => {
  const sink = new FakeSink()
  const timers = new FakeTimers()
  const core = new DraftCore(sink, timers, DRAFT_DELAY_MS)
  const original: Doc = { name: { known: 'A' }, unknown: 1, extensions: { app: { x: 1 } } }
  core.load('k', 'people', 'p', original)
  core.change('k', 'people', 'p', ['name', 'known'], 'B')
  assert.equal((core.snapshot('k', 'people', 'p')?.doc?.name as Doc).known, 'B')
  assert.equal(core.snapshot('k', 'people', 'p')?.state, 'saving')
  assert.equal(core.snapshot('k', 'people', 'p')?.doc === original, false)
  timers.advance(399)
  await tick()
  assert.equal(sink.writes.length, 0)
  core.change('k', 'people', 'p', ['name', 'known'], 'C')
  timers.advance(399)
  await tick()
  assert.equal(sink.writes.length, 0)
  timers.advance(1)
  await tick(8)
  assert.equal(sink.writes.length, 1)
  assert.equal((sink.writes[0]!.doc.name as Doc).known, 'C')
  assert.equal(sink.writes[0]!.doc.unknown, 1)
  assert.deepEqual(sink.writes[0]!.doc.extensions, { app: { x: 1 } })
  assert.equal(core.snapshot('k', 'people', 'p')?.state, 'saved')
})

test('extensions are never touched', () => {
  const sink = new FakeSink()
  const timers = new FakeTimers()
  const core = new DraftCore(sink, timers)
  const original: Doc = { name: { known: 'A' }, extensions: { app: { x: 1 } } }
  core.load('k', 'people', 'p', original)
  core.change('k', 'people', 'p', ['extensions', 'app', 'x'], 2)
  core.change('k', 'people', 'p', ['extensions'], { other: true })
  assert.equal(core.snapshot('k', 'people', 'p')?.doc, original)
  assert.equal(core.pending('k', 'people', 'p'), false)
})

test('a change made while a write is under way is not lost', async () => {
  const sink = new FakeSink()
  const timers = new FakeTimers()
  const core = new DraftCore(sink, timers)
  core.load('k', 'people', 'p', { name: { known: 'A' } })
  let release!: () => void
  sink.gate = new Promise<void>((resolve) => { release = resolve })
  core.change('k', 'people', 'p', ['name', 'known'], 'B')
  timers.advance(400)
  await tick(3)
  assert.equal(sink.writes.length, 0)
  core.change('k', 'people', 'p', ['name', 'known'], 'C')
  release()
  sink.gate = null
  await tick(10)
  assert.equal(sink.writes.length, 1)
  assert.equal((sink.writes[0]!.doc.name as Doc).known, 'B')
  assert.equal(core.snapshot('k', 'people', 'p')?.state, 'saving')
  timers.advance(400)
  await tick(10)
  assert.equal(sink.writes.length, 2)
  assert.equal((sink.writes[1]!.doc.name as Doc).known, 'C')
  assert.equal(core.snapshot('k', 'people', 'p')?.state, 'saved')
})

test('flush writes pending changes at once and flushAll covers every record', async () => {
  const sink = new FakeSink()
  const timers = new FakeTimers()
  const core = new DraftCore(sink, timers)
  core.load('k', 'people', 'p', { name: { known: 'A' } })
  core.load('k', 'people', 'q', { name: { known: 'Q' } })
  core.change('k', 'people', 'p', ['name', 'known'], 'B')
  core.change('k', 'people', 'q', ['name', 'known'], 'R')
  await core.flush('k', 'people', 'p')
  assert.equal(sink.writes.length, 1)
  assert.equal(sink.writes[0]!.id, 'p')
  assert.equal(core.pending('k', 'people', 'p'), false)
  assert.equal(core.pending('k', 'people', 'q'), true)
  await core.flushAll()
  assert.equal(sink.writes.length, 2)
  assert.deepEqual(sink.writes.map((w) => w.id).sort(), ['p', 'q'])
  timers.advance(1000)
  await tick(4)
  assert.equal(sink.writes.length, 2)
})

test('a failed write sets error and the next change writes again', async () => {
  const sink = new FakeSink()
  const timers = new FakeTimers()
  const core = new DraftCore(sink, timers)
  core.load('k', 'people', 'p', { name: { known: 'A' } })
  sink.failNext = true
  core.change('k', 'people', 'p', ['name', 'known'], 'B')
  await core.flush('k', 'people', 'p')
  assert.equal(core.snapshot('k', 'people', 'p')?.state, 'error')
  core.change('k', 'people', 'p', ['name', 'known'], 'C')
  timers.advance(400)
  await tick(8)
  assert.equal(sink.writes.length, 1)
  assert.equal((sink.writes[0]!.doc.name as Doc).known, 'C')
  assert.equal(core.snapshot('k', 'people', 'p')?.state, 'saved')
})

test('flushDrafts waits for the pages\' own writes and answers false when one fails', async () => {
  let written = false
  const off = onFlush(async () => { written = true; return true })
  assert.equal(await flushDrafts(), true)
  assert.equal(written, true)
  off()
  const offBad = onFlush(async () => false)
  assert.equal(await flushDrafts(), false)
  offBad()
  assert.equal(await flushDrafts(), true)
})
