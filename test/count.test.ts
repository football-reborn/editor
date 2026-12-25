// The cookie choice and the anonymous count: parsing and writing the shared cookie, the device and day rules, the exact report
// bodies, once a day, a failed answer kept out of storage, technical clearing, refused storage and nothing off the online host.
import test from 'node:test'
import assert from 'node:assert/strict'

import { ONLINE, consentCookie, parseConsent } from '../src/app/consent.ts'
import {
  CountReporter,
  VISIT_KEY,
  dayString,
  deviceOf,
  exportBody,
  visitBody,
  type CountHost,
  type CountStorage,
} from '../src/app/count.ts'

class MemoryStorage implements CountStorage {
  values = new Map<string, string>()
  getItem(key: string): string | null { return this.values.get(key) ?? null }
  setItem(key: string, value: string): void { this.values.set(key, value) }
  removeItem(key: string): void { this.values.delete(key) }
}

function setup(over: Partial<CountHost> = {}): { reporter: CountReporter; host: CountHost; sent: string[]; storage: MemoryStorage } {
  const sent: string[] = []
  const storage = new MemoryStorage()
  const host: CountHost = {
    online: true,
    choice: () => 'all',
    storage,
    send: (body) => { sent.push(body); return true },
    now: () => new Date(2026, 11, 26, 12, 0, 0),
    lang: () => 'en',
    device: () => 'computer',
    ...over,
  }
  return { reporter: new CountReporter(host), host, sent, storage }
}

test('the shared fr-consent cookie is read only as all or technical and written exactly', () => {
  assert.equal(parseConsent(''), null)
  assert.equal(parseConsent('other=all'), null)
  assert.equal(parseConsent('fr-consent=all'), 'all')
  assert.equal(parseConsent('a=1; fr-consent=technical; b=2'), 'technical')
  assert.equal(parseConsent('fr-consent=ALL'), null)
  assert.equal(parseConsent('fr-consent=maybe'), null)
  assert.equal(parseConsent('fr-consent='), null)
  assert.equal(consentCookie('all'), 'fr-consent=all; Path=/; Max-Age=31536000; SameSite=Lax; Domain=footballreborn.com; Secure')
  assert.equal(consentCookie('technical'), 'fr-consent=technical; Path=/; Max-Age=31536000; SameSite=Lax; Domain=footballreborn.com; Secure')
})

test('the device comes from the smaller side and a coarse pointer, and the day is local', () => {
  assert.equal(deviceOf({ width: 360, height: 640 }, true), 'phone')
  assert.equal(deviceOf({ width: 640, height: 360 }, false), 'phone')
  assert.equal(deviceOf({ width: 600, height: 1000 }, true), 'tablet')
  assert.equal(deviceOf({ width: 1099, height: 1000 }, true), 'tablet')
  assert.equal(deviceOf({ width: 800, height: 1200 }, false), 'computer')
  assert.equal(deviceOf({ width: 1100, height: 1200 }, true), 'computer')
  assert.equal(dayString(new Date(2026, 0, 2, 23, 59, 59)), '2026-01-02')
  assert.equal(dayString(new Date(2026, 11, 26, 0, 0, 0)), '2026-12-26')
})

test('the report bodies carry only what they say, exactly', () => {
  assert.equal(
    JSON.stringify(visitBody('en', 'phone', true)),
    '{"app":"editor","use":{"lang":"en","device":"phone"},"new":true}',
  )
  assert.equal(
    JSON.stringify(visitBody('en', 'tablet', false)),
    '{"app":"editor","use":{"lang":"en","device":"tablet"},"new":false}',
  )
  assert.equal(JSON.stringify(exportBody()), '{"app":"editor","open":false,"exports":1}')
})

test('the opening report is sent once a local day and marks the device as known', async () => {
  let now = new Date(2026, 11, 26, 9, 0, 0)
  const { reporter, sent, storage } = setup({ now: () => now })
  await reporter.visit()
  assert.equal(sent.length, 1)
  assert.deepEqual(JSON.parse(sent[0]!), { app: 'editor', use: { lang: 'en', device: 'computer' }, new: true })
  assert.equal(storage.getItem(VISIT_KEY), '2026-12-26')

  await reporter.visit()
  assert.equal(sent.length, 1)

  now = new Date(2026, 11, 27, 9, 0, 0)
  await reporter.visit()
  assert.equal(sent.length, 2)
  assert.deepEqual(JSON.parse(sent[1]!), { app: 'editor', use: { lang: 'en', device: 'computer' }, new: false })
  assert.equal(storage.getItem(VISIT_KEY), '2026-12-27')
})

test('a failed answer is not stored and can be tried again', async () => {
  let ok = false
  const sent: string[] = []
  const { reporter, storage } = setup({ send: (body) => { sent.push(body); return ok } })
  await reporter.visit()
  assert.equal(sent.length, 1)
  assert.equal(storage.getItem(VISIT_KEY), null)

  ok = true
  await reporter.visit()
  assert.equal(sent.length, 2)
  assert.equal(JSON.parse(sent[1]!).new, true)
  assert.equal(storage.getItem(VISIT_KEY), '2026-12-26')
})

test('a send that throws is harmless and stores nothing', async () => {
  const { reporter, storage } = setup({ send: () => { throw new Error('network') } })
  await assert.doesNotReject(() => reporter.visit())
  assert.equal(storage.getItem(VISIT_KEY), null)
})

test('the export report is sent only after all', async () => {
  const all = setup()
  await all.reporter.exported()
  assert.deepEqual(all.sent, ['{"app":"editor","open":false,"exports":1}'])

  const technical = setup({ choice: () => 'technical' })
  await technical.reporter.exported()
  assert.equal(technical.sent.length, 0)
})

test('technical clears the visit marker and sends nothing', async () => {
  const { reporter, sent, storage } = setup({ choice: () => 'technical' })
  storage.setItem(VISIT_KEY, '2026-12-25')
  reporter.technical()
  assert.equal(storage.getItem(VISIT_KEY), null)
  await reporter.visit()
  await reporter.exported()
  assert.equal(sent.length, 0)
})

test('refused storage is harmless', async () => {
  const sent: string[] = []
  const refused: CountStorage = {
    getItem: () => { throw new Error('refused') },
    setItem: () => { throw new Error('refused') },
    removeItem: () => { throw new Error('refused') },
  }
  const { reporter } = setup({ storage: refused, send: (body) => { sent.push(body); return true } })
  await assert.doesNotReject(() => reporter.visit())
  assert.equal(sent.length, 1)
  assert.doesNotThrow(() => reporter.technical())
  await assert.doesNotReject(() => reporter.exported())
  assert.equal(sent.length, 2)

  const none = setup({ storage: null })
  await assert.doesNotReject(() => none.reporter.visit())
  assert.doesNotThrow(() => none.reporter.technical())
  await assert.doesNotReject(() => none.reporter.exported())
})

test('nothing is sent or cleared off the online host', async () => {
  assert.equal(ONLINE, false)
  const sent: string[] = []
  const { reporter, storage } = setup({ online: false, send: (body) => { sent.push(body); return true } })
  storage.setItem(VISIT_KEY, '2026-12-25')
  await reporter.visit()
  await reporter.exported()
  reporter.technical()
  assert.equal(sent.length, 0)
  assert.equal(storage.getItem(VISIT_KEY), '2026-12-25')
})
