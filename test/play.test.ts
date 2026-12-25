import test from 'node:test'
import assert from 'node:assert/strict'

import {
  GAME_ORIGIN,
  GAME_URL,
  PLAY_URL,
  PlayMachine,
  type PlayHost,
  type PlayMessageEvent,
  type PlaySnapshot,
  type PlayWindowHandle,
} from '../src/app/play.ts'

class FakeHandle implements PlayWindowHandle {
  closed = false
  sent: { message: Record<string, unknown>; targetOrigin: string; transfer?: Transferable[] }[] = []
  closeCalls = 0

  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void {
    this.sent.push({ message: message as Record<string, unknown>, targetOrigin, transfer })
  }

  close(): void {
    this.closeCalls += 1
    this.closed = true
  }
}

class FakeHost implements PlayHost {
  handle: FakeHandle | null = new FakeHandle()
  opened: { url: string; target: string }[] = []
  listeners = new Set<(event: PlayMessageEvent) => void>()

  open(url: string, target: string): PlayWindowHandle | null {
    this.opened.push({ url, target })
    return this.handle
  }

  addEventListener(type: 'message', listener: (event: PlayMessageEvent) => void): void {
    if (type === 'message') this.listeners.add(listener)
  }

  removeEventListener(type: 'message', listener: (event: PlayMessageEvent) => void): void {
    if (type === 'message') this.listeners.delete(listener)
  }

  emit(event: PlayMessageEvent): void {
    for (const listener of [...this.listeners]) listener(event)
  }
}

const setup = (name = 'Made Up Almanac') => {
  const host = new FakeHost()
  const states: PlaySnapshot[] = []
  const machine = new PlayMachine({ name, host, onState: (snapshot) => states.push(snapshot) })
  return { host, machine, states }
}

const fromGame = (host: FakeHost, data: unknown, over: Partial<PlayMessageEvent> = {}): PlayMessageEvent => ({
  origin: GAME_ORIGIN,
  source: host.handle,
  data,
  ...over,
})

test('the game URL defaults to Football Reborn and its origin is the one spoken to', () => {
  assert.equal(GAME_URL, 'https://play.footballreborn.com')
  assert.equal(GAME_ORIGIN, 'https://play.footballreborn.com')
  assert.equal(PLAY_URL, 'https://play.footballreborn.com/#almanac-from-editor')
})

test('start opens the game synchronously and a blocked tab is reported', () => {
  const { host, machine } = setup()
  const snapshot = machine.start()
  assert.equal(snapshot.state, 'preparing')
  assert.deepEqual(host.opened, [{ url: PLAY_URL, target: '_blank' }])
  assert.equal(host.listeners.size, 1)

  const blocked = new FakeHost()
  blocked.handle = null
  const machineBlocked = new PlayMachine({ name: 'X', host: blocked })
  assert.equal(machineBlocked.start().state, 'blocked')
  assert.equal(blocked.listeners.size, 0)
})

test('ready before the build waits, then sends a copy of the bytes and transfers it', () => {
  const { host, machine } = setup()
  machine.start()
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 1 }))
  assert.equal(machine.snapshot.state, 'preparing')
  assert.equal(host.handle!.sent.length, 0)

  const bytes = new Uint8Array([1, 2, 3])
  machine.setBytes(bytes)
  assert.equal(machine.snapshot.state, 'sent')
  assert.equal(host.handle!.sent.length, 1)
  const sent = host.handle!.sent[0]!
  assert.equal(sent.targetOrigin, GAME_ORIGIN)
  assert.equal(sent.message.type, 'fr-almanac')
  assert.equal(sent.message.v, 1)
  assert.equal(sent.message.name, 'Made Up Almanac')
  assert.ok(sent.message.bytes instanceof ArrayBuffer)
  assert.deepEqual([...new Uint8Array(sent.message.bytes as ArrayBuffer)], [1, 2, 3])
  assert.equal(sent.transfer?.length, 1)
  assert.equal(sent.transfer?.[0], sent.message.bytes)
  assert.notEqual(sent.message.bytes, bytes.buffer)
  assert.deepEqual([...bytes], [1, 2, 3])
})

test('ready after the build sends at once', () => {
  const { host, machine } = setup()
  machine.start()
  machine.setBytes(new Uint8Array([4, 5]))
  assert.equal(machine.snapshot.state, 'waiting')
  assert.equal(host.handle!.sent.length, 0)
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 1 }))
  assert.equal(machine.snapshot.state, 'sent')
  assert.equal(host.handle!.sent.length, 1)
})

test('wrong origin, source, version and shape are ignored', () => {
  const { host, machine } = setup()
  machine.start()
  machine.setBytes(new Uint8Array([1]))
  const ready = { type: 'fr-almanac-ready', v: 1 }
  host.emit(fromGame(host, ready, { origin: 'https://example.test' }))
  host.emit(fromGame(host, ready, { source: {} }))
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 2 }))
  host.emit(fromGame(host, { type: 'fr-almanac-ready' }))
  host.emit(fromGame(host, 'ready'))
  host.emit(fromGame(host, { type: 'fr-almanac-received', v: 2, ok: true }))
  host.emit(fromGame(host, { type: 'fr-almanac-received', v: 1, ok: 'yes' }))
  assert.equal(machine.snapshot.state, 'waiting')
  assert.equal(host.handle!.sent.length, 0)
})

test('a second ready answers again with a fresh copy of the kept bytes', () => {
  const { host, machine } = setup()
  machine.start()
  const bytes = new Uint8Array([7, 8, 9])
  machine.setBytes(bytes)
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 1 }))
  host.emit(fromGame(host, { type: 'fr-almanac-received', v: 1, ok: true }))
  assert.equal(machine.snapshot.state, 'received')
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 1 }))
  assert.equal(host.handle!.sent.length, 2)
  const first = host.handle!.sent[0]!.message.bytes as ArrayBuffer
  const second = host.handle!.sent[1]!.message.bytes as ArrayBuffer
  assert.notEqual(first, second)
  assert.deepEqual([...new Uint8Array(second)], [7, 8, 9])
  assert.deepEqual([...bytes], [7, 8, 9])
  assert.equal(machine.snapshot.state, 'sent')
})

test('a refusal shows the message as plain text, cut to 300 characters', () => {
  const { host, machine } = setup()
  machine.start()
  machine.setBytes(new Uint8Array([1]))
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 1 }))
  host.emit(fromGame(host, { type: 'fr-almanac-received', v: 1, ok: false, message: 'x'.repeat(400) }))
  assert.equal(machine.snapshot.state, 'refused')
  assert.equal(machine.snapshot.message?.length, 300)
  assert.equal(machine.snapshot.buildRefused, false)

  const again = setup()
  again.machine.start()
  again.machine.setBytes(new Uint8Array([1]))
  again.host.emit(fromGame(again.host, { type: 'fr-almanac-ready', v: 1 }))
  again.host.emit(fromGame(again.host, { type: 'fr-almanac-received', v: 1, ok: false }))
  assert.equal(again.machine.snapshot.state, 'refused')
  assert.equal(again.machine.snapshot.message, '')
})

test('a refused build closes the tab, stops listening and marks the refusal', () => {
  const { host, machine } = setup()
  machine.start()
  machine.setBytes(new Uint8Array([1]))
  machine.setBuildRefused()
  assert.equal(machine.snapshot.state, 'refused')
  assert.equal(machine.snapshot.buildRefused, true)
  assert.equal(host.handle!.closeCalls, 1)
  assert.equal(host.listeners.size, 0)
  host.emit(fromGame(host, { type: 'fr-almanac-ready', v: 1 }))
  assert.equal(machine.snapshot.state, 'refused')
})

test('a closed tab or page leave removes the listener and reports closed', () => {
  const closed = setup()
  closed.machine.start()
  closed.machine.setBytes(new Uint8Array([1]))
  closed.host.handle!.closed = true
  closed.machine.poll()
  assert.equal(closed.machine.snapshot.state, 'closed')
  assert.equal(closed.host.listeners.size, 0)

  const left = setup()
  left.machine.start()
  left.machine.dispose()
  assert.equal(left.host.listeners.size, 0)
  left.host.emit(fromGame(left.host, { type: 'fr-almanac-ready', v: 1 }))
  assert.equal(left.machine.snapshot.state, 'preparing')

  const aborted = setup()
  aborted.machine.start()
  aborted.machine.abort('not saved')
  assert.equal(aborted.machine.snapshot.state, 'closed')
  assert.equal(aborted.machine.snapshot.message, 'not saved')
  assert.equal(aborted.host.handle!.closeCalls, 1)
  assert.equal(aborted.host.listeners.size, 0)
})
