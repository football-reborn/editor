import test from 'node:test'
import assert from 'node:assert/strict'

import { docs, getAt, int, isDoc, pathOf, pointerOf, setAt, text, yearOf } from '../src/core/values.ts'

test('checked reads accept only the right shapes', () => {
  assert.equal(isDoc({}), true)
  assert.equal(isDoc(Object.create(null)), true)
  assert.equal(isDoc([]), false)
  assert.equal(isDoc(null), false)
  assert.equal(isDoc('x'), false)
  assert.equal(isDoc(new Date()), false)
  assert.deepEqual(docs([{ a: 1 }, 'x', null, [], { b: 2 }]), [{ a: 1 }, { b: 2 }])
  assert.deepEqual(docs('nope'), [])
  assert.equal(text('hi'), 'hi')
  assert.equal(text(3), null)
  assert.equal(int(3), 3)
  assert.equal(int(3.5), null)
  assert.equal(int(NaN), null)
  assert.equal(yearOf('1931-01-20'), 1931)
  assert.equal(yearOf('1931'), 1931)
  assert.equal(yearOf(1931), null)
  assert.equal(yearOf('nope'), null)
})

test('setAt copies only containers on the path and keeps other keys in place', () => {
  const doc = { a: 1, b: { c: 2, d: 3 }, e: { f: 4 } }
  const next = setAt(doc, ['b', 'c'], 9)
  assert.deepEqual(next, { a: 1, b: { c: 9, d: 3 }, e: { f: 4 } })
  assert.equal(next === doc, false)
  assert.equal(next.b === doc.b, false)
  assert.equal(next.e, doc.e)
  assert.deepEqual(Object.keys(next), ['a', 'b', 'e'])
  assert.deepEqual(Object.keys(next.b), ['c', 'd'])
})

test('setAt creates missing containers, arrays for numbers', () => {
  assert.deepEqual(setAt({}, ['a', 'b'], 1), { a: { b: 1 } })
  assert.deepEqual(setAt({}, ['list', 0, 'x'], 2), { list: [{ x: 2 }] })
  assert.deepEqual(setAt({ a: 'wrong' }, ['a', 'b'], 1), { a: { b: 1 } })
  assert.deepEqual(setAt({ a: { b: 1 } }, ['a', 'b'], undefined), { a: {} })
  assert.deepEqual(setAt({}, ['a', 'b'], undefined), {})
})

test('setAt removes keys and splices arrays without dropping parents', () => {
  const doc = { items: [{ a: 1 }, { a: 2 }, { a: 3 }], keep: true }
  assert.deepEqual(setAt(doc, ['items', 1], undefined), { items: [{ a: 1 }, { a: 3 }], keep: true })
  assert.deepEqual(setAt(doc, ['items', 1, 'a'], undefined), { items: [{ a: 1 }, {}, { a: 3 }], keep: true })
  assert.deepEqual(setAt({ a: { b: 1 } }, ['a', 'b'], undefined), { a: {} })
  assert.deepEqual(setAt({ a: [1] }, ['a', 0], undefined), { a: [] })
})

test('__proto__ stays an own key and never changes the prototype', () => {
  const doc: Record<string, unknown> = {}
  Object.defineProperty(doc, '__proto__', { value: { polluted: false }, enumerable: true, writable: true, configurable: true })
  assert.equal(Object.getPrototypeOf(doc), Object.prototype)
  const next = setAt(doc, ['__proto__', 'polluted'], true)
  assert.equal(Object.getPrototypeOf(next), Object.prototype)
  assert.equal(Object.hasOwn(next, '__proto__'), true)
  assert.deepEqual(next['__proto__'], { polluted: true })
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.deepEqual(setAt({}, ['__proto__', 'x'], 1)['__proto__'], { x: 1 })
  assert.equal(getAt(next, ['__proto__', 'polluted']), true)
})

test('getAt and pointers follow arrays and escapes', () => {
  const doc = { 'a/b': { '~x': [10, { '': 20 }] } }
  const path = ['a/b', '~x', 1, '']
  assert.equal(getAt(doc, path), 20)
  const pointer = pointerOf(path)
  assert.equal(pointer, '/a~1b/~0x/1/')
  assert.deepEqual(pathOf(pointer, doc), path)
  assert.equal(pointerOf([]), '')
  assert.deepEqual(pathOf('', doc), [])
  assert.deepEqual(pathOf('/a~1b/~0x/1/team', doc), ['a/b', '~x', 1, 'team'])
})
