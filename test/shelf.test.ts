import test from 'node:test'
import assert from 'node:assert/strict'

import type { AlmanacInfo } from '../src/core/types.ts'
import {
  listenShelf,
  type ShelfBuild,
  type ShelfHandlers,
  type ShelfMessageEvent,
  type ShelfParent,
  type ShelfWindow,
} from '../src/shelf/shelf.ts'

const ORIGIN = 'https://play.footballreborn.com'

class FakeParent implements ShelfParent {
  sent: { message: unknown; origin: string; transfer?: Transferable[] }[] = []

  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void {
    this.sent.push({ message, origin: targetOrigin, transfer })
  }
}

class FakeWindow implements ShelfWindow {
  parent: ShelfParent
  listeners: ((event: ShelfMessageEvent) => void)[] = []

  constructor(parent?: ShelfParent) {
    this.parent = parent ?? this
  }

  postMessage(): void {
    throw new Error('the window itself must not be posted to')
  }

  addEventListener(type: 'message', listener: (event: ShelfMessageEvent) => void): void {
    if (type === 'message') this.listeners.push(listener)
  }

  emit(event: ShelfMessageEvent): void {
    for (const listener of [...this.listeners]) listener(event)
  }
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

const info = (key: string, name: string, changedAt: number, label = 'file.zip'): AlmanacInfo => ({
  key,
  name,
  origin: { type: 'file', label },
  createdAt: 1,
  changedAt,
  revision: 1,
  exported: null,
  people: 1,
  clubs: 2,
  nations: 3,
})

function setup(handlers: Partial<ShelfHandlers> = {}) {
  const parent = new FakeParent()
  const win = new FakeWindow(parent)
  listenShelf(win, ORIGIN, {
    list: handlers.list ?? (async () => []),
    build: handlers.build ?? (async () => ({ name: 'Built', bytes: new ArrayBuffer(0) })),
  })
  return { parent, win }
}

const fromGame = (parent: FakeParent, data: unknown, over: Partial<ShelfMessageEvent> = {}): ShelfMessageEvent => ({
  origin: ORIGIN,
  source: parent,
  data,
  ...over,
})

const open = (id: number, key: string) => ({ type: 'fr-shelf-open', v: 1, id, key })
const list = (id: number) => ({ type: 'fr-shelf-list', v: 1, id })

const coded = (code: string): Error & { code: string } => {
  const error = new Error(code) as Error & { code: string }
  error.code = code
  return error
}

test('a top-level page listens to nothing', () => {
  const win = new FakeWindow()
  const seen: string[] = []
  listenShelf(win, ORIGIN, {
    list: async () => { seen.push('list'); return [] },
    build: async () => { seen.push('build'); return { name: 'X', bytes: new ArrayBuffer(0) } },
  })
  assert.equal(win.listeners.length, 0)
  assert.deepEqual(seen, [])
})

test('another origin or another source is ignored', async () => {
  const { parent, win } = setup()
  win.emit(fromGame(parent, list(1), { origin: 'https://example.test' }))
  win.emit(fromGame(parent, list(1), { source: null }))
  win.emit(fromGame(parent, list(1), { source: new FakeWindow() }))
  win.emit(fromGame(parent, open(1, 'key'), { source: {} }))
  await flush()
  assert.equal(parent.sent.length, 0)
})

test('malformed messages get no answer at all', async () => {
  const { parent, win } = setup()
  const bad: unknown[] = [
    null,
    'fr-shelf-list',
    [],
    { type: 'fr-shelf-list' },
    { type: 'fr-shelf-list', v: 2, id: 1 },
    { type: 'fr-shelf-list', v: 1 },
    { type: 'fr-shelf-list', v: 1, id: -1 },
    { type: 'fr-shelf-list', v: 1, id: 1.5 },
    { type: 'fr-shelf-list', v: 1, id: '1' },
    { type: 'fr-shelf-list', v: 1, id: Number.MAX_SAFE_INTEGER + 1 },
    { type: 'fr-shelf-open', v: 1, id: 1 },
    { type: 'fr-shelf-open', v: 1, id: 1, key: '' },
    { type: 'fr-shelf-open', v: 1, id: 1, key: 'x'.repeat(65) },
    { type: 'fr-shelf-open', v: 1, id: 1, key: 7 },
    { type: 'fr-shelf-open', v: 2, id: 1, key: 'key' },
    { type: 'fr-shelf-other', v: 1, id: 1, key: 'key' },
  ]
  for (const data of bad) win.emit(fromGame(parent, data))
  await flush()
  assert.equal(parent.sent.length, 0)
})

test('list answers newest first, caps at 200 and names rows trimmed, cut, labelled or left out', async () => {
  const many = Array.from({ length: 205 }, (_, i) => info(`k${i}`, `Almanac ${i}`, 1000 + i))
  const first = setup({ list: async () => many })
  first.win.emit(fromGame(first.parent, list(5)))
  await flush()
  assert.equal(first.parent.sent.length, 1)
  const sent = first.parent.sent[0]!
  assert.equal(sent.origin, ORIGIN)
  assert.equal(sent.transfer, undefined)
  const message = sent.message as { type: string; v: number; id: number; almanacs: unknown[] }
  assert.equal(message.type, 'fr-shelf')
  assert.equal(message.v, 1)
  assert.equal(message.id, 5)
  assert.equal(message.almanacs.length, 200)
  assert.deepEqual((message.almanacs[0] as { key: string }).key, 'k204')
  assert.deepEqual((message.almanacs[199] as { key: string }).key, 'k5')
  for (let i = 1; i < message.almanacs.length; i++) {
    const prev = message.almanacs[i - 1] as { changedAt: number }
    const next = message.almanacs[i] as { changedAt: number }
    assert.ok(prev.changedAt >= next.changedAt)
  }

  const second = setup({
    list: async () => [
      info('trim', '  Trimmed Name  ', 5),
      info('long', 'x'.repeat(250), 4),
      info('label', '', 3, 'Archive.zip'),
      info('blank-label', '   ', 2, '  Label Only  '),
      info('none', '', 1, ''),
      info('none2', '  ', 0, '   '),
    ],
  })
  second.win.emit(fromGame(second.parent, list(6)))
  await flush()
  assert.deepEqual(second.parent.sent[0]!.message, {
    type: 'fr-shelf',
    v: 1,
    id: 6,
    almanacs: [
      { key: 'trim', name: 'Trimmed Name', changedAt: 5, people: 1, clubs: 2, nations: 3 },
      { key: 'long', name: 'x'.repeat(200), changedAt: 4, people: 1, clubs: 2, nations: 3 },
      { key: 'label', name: 'Archive.zip', changedAt: 3, people: 1, clubs: 2, nations: 3 },
      { key: 'blank-label', name: 'Label Only', changedAt: 2, people: 1, clubs: 2, nations: 3 },
    ],
  })
  assert.equal(second.parent.sent[0]!.origin, ORIGIN)
})

test('a listing failure answers an empty list', async () => {
  const { parent, win } = setup({ list: async () => { throw new Error('nope') } })
  win.emit(fromGame(parent, list(9)))
  await flush()
  assert.equal(parent.sent.length, 1)
  assert.equal(parent.sent[0]!.origin, ORIGIN)
  assert.deepEqual(parent.sent[0]!.message, { type: 'fr-shelf', v: 1, id: 9, almanacs: [] })
})

test('open answers the built bytes transferred and posts to the exact origin', async () => {
  const bytes = new ArrayBuffer(3)
  new Uint8Array(bytes).set([1, 2, 3])
  const keys: string[] = []
  const { parent, win } = setup({
    build: async (key) => {
      keys.push(key)
      return { name: 'Built Almanac', bytes }
    },
  })
  win.emit(fromGame(parent, open(0, 'almanac-key')))
  await flush()
  assert.deepEqual(keys, ['almanac-key'])
  assert.equal(parent.sent.length, 1)
  const sent = parent.sent[0]!
  assert.equal(sent.origin, ORIGIN)
  assert.notEqual(sent.origin, '*')
  assert.equal((sent.message as { type: string }).type, 'fr-shelf-almanac')
  assert.equal((sent.message as { v: number }).v, 1)
  assert.equal((sent.message as { id: number }).id, 0)
  assert.equal((sent.message as { name: string }).name, 'Built Almanac')
  assert.equal((sent.message as { bytes: ArrayBuffer }).bytes, bytes)
  assert.equal(sent.transfer?.length, 1)
  assert.equal(sent.transfer?.[0], bytes)
})

test('open failures answer gone, invalid or failed', async () => {
  const cases: [() => Promise<ShelfBuild>, string][] = [
    [async () => { throw coded('gone') }, 'gone'],
    [async () => { throw coded('invalid') }, 'invalid'],
    [async () => { throw coded('other') }, 'failed'],
    [async () => { throw new Error('plain') }, 'failed'],
  ]
  for (let i = 0; i < cases.length; i++) {
    const [build, expected] = cases[i]!
    const { parent, win } = setup({ build })
    win.emit(fromGame(parent, open(20 + i, 'key')))
    await flush()
    assert.equal(parent.sent.length, 1)
    assert.equal(parent.sent[0]!.origin, ORIGIN)
    assert.deepEqual(parent.sent[0]!.message, { type: 'fr-shelf-almanac', v: 1, id: 20 + i, error: expected })
    assert.equal(parent.sent[0]!.transfer, undefined)
  }
})

test('two opens run one after the other', async () => {
  const pending: { key: string; resolve: (value: ShelfBuild) => void }[] = []
  const calls: string[] = []
  const { parent, win } = setup({
    build: (key) => new Promise<ShelfBuild>((resolve) => {
      calls.push(key)
      pending.push({ key, resolve })
    }),
  })
  win.emit(fromGame(parent, open(1, 'first')))
  await flush()
  assert.deepEqual(calls, ['first'])
  win.emit(fromGame(parent, open(2, 'second')))
  await flush()
  assert.deepEqual(calls, ['first'])
  assert.equal(parent.sent.length, 0)

  pending[0]!.resolve({ name: 'First', bytes: new ArrayBuffer(1) })
  await flush()
  assert.deepEqual(calls, ['first', 'second'])
  assert.equal(parent.sent.length, 1)
  assert.equal((parent.sent[0]!.message as { id: number }).id, 1)

  pending[1]!.resolve({ name: 'Second', bytes: new ArrayBuffer(1) })
  await flush()
  assert.equal(parent.sent.length, 2)
  assert.equal((parent.sent[1]!.message as { id: number }).id, 2)
  assert.equal(parent.sent[1]!.origin, ORIGIN)
})
