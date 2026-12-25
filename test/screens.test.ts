import test from 'node:test'
import assert from 'node:assert/strict'

import { START, TABS, addressOf, parseAddress } from '../src/app/screens.ts'

test('the list address is #/ and round-trips', () => {
  assert.equal(addressOf(START), '#/')
  assert.deepEqual(parseAddress('#/'), START)
  assert.deepEqual(parseAddress('/'), START)
  assert.deepEqual(parseAddress(''), START)
  assert.deepEqual(parseAddress('#'), START)
})

test('every tab of an almanac has an address and round-trips', () => {
  for (const tab of TABS) {
    const screen = { name: 'almanac' as const, key: 'my-almanac', tab }
    const address = addressOf(screen)
    assert.equal(address, `#/a/my-almanac/${tab}`)
    assert.deepEqual(parseAddress(address), screen)
  }
  assert.deepEqual(TABS, ['people', 'clubs', 'nations', 'almanac', 'check', 'export'])
})

test('a record address encodes its key and id and round-trips', () => {
  const screen = { name: 'record' as const, key: 'a b', tab: 'people' as const, id: 'club/1 & co' }
  const address = addressOf(screen)
  assert.equal(address, '#/a/a%20b/people/club%2F1%20%26%20co')
  assert.deepEqual(parseAddress(address), screen)
  assert.deepEqual(parseAddress('#/a/key/clubs/plain-id'), { name: 'record', key: 'key', tab: 'clubs', id: 'plain-id' })
  assert.deepEqual(parseAddress('#/a/key/nations/n-1'), { name: 'record', key: 'key', tab: 'nations', id: 'n-1' })
})

test('a record keeps its JSON pointer from ?at= and round-trips', () => {
  const screen = { name: 'record' as const, key: 'k', tab: 'people' as const, id: 'p', at: '/player/career/0/club' }
  const address = addressOf(screen)
  assert.equal(address, '#/a/k/people/p?at=%2Fplayer%2Fcareer%2F0%2Fclub')
  assert.deepEqual(parseAddress(address), screen)
  assert.deepEqual(parseAddress('#/a/k/people/p?at='), { name: 'record', key: 'k', tab: 'people', id: 'p', at: '' })
  assert.deepEqual(addressOf({ name: 'record', key: 'k', tab: 'people', id: 'p', at: '' }), '#/a/k/people/p?at=')
})

test('an unknown address goes to the list', () => {
  for (const address of [
    '#/unknown', '#/a', '#/a/k', '#/a/k/nope', '#/a/k/people/extra/more', '#/a/k/almanac/x', '#/a//people',
    '#/a/k/people?at=%2Fx', '#/a/k/people/id?other=1', '#/a/k/people/id?at=%E0%A4%A', '#/a/k/people/%E0%A4%A',
    '#/a/k/check/id', '#/a/k/export/id',
  ]) {
    assert.deepEqual(parseAddress(address), START, address)
  }
})
