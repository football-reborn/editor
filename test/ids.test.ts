import test from 'node:test'
import assert from 'node:assert/strict'

import { clubId, personId, slugOf } from '../src/core/ids.ts'

test('slugOf folds accents and special letters, and joins words with single hyphens', () => {
  assert.equal(slugOf('Brackwater Rovers'), 'brackwater-rovers')
  assert.equal(slugOf('Dario Selvanotte'), 'dario-selvanotte')
  assert.equal(slugOf('São Paulo'), 'sao-paulo')
  assert.equal(slugOf('Ångström Ægir'), 'angstrom-aegir')
  assert.equal(slugOf('Straße Øresund'), 'strasse-oresund')
  assert.equal(slugOf('Œuvre Đuro Đorđević'), 'oeuvre-duro-dordevic')
  assert.equal(slugOf('Þór Łódź ıi Ħamrun Ŋ'), 'thor-lodz-ii-hamrun-ng')
  assert.equal(slugOf('  ---Hello,   World!!---  '), 'hello-world')
  assert.equal(slugOf(''), '')
  assert.equal(slugOf('!!!'), '')
  assert.equal(slugOf('Harbour 1880'), 'harbour-1880')
})

test('personId adds the birth year and a collision suffix', () => {
  assert.equal(personId('Dario Selvanotte', 1979, () => false), 'dario-selvanotte-1979')
  const taken = new Set(['ivo-pellacane-1970', 'ivo-pellacane-1970-2'])
  assert.equal(personId('Ivo Pellacane', 1970, (id) => taken.has(id)), 'ivo-pellacane-1970-3')
  assert.equal(personId('', 1970, () => false), '')
  assert.equal(personId('Ivo', null, () => false), '')
})

test('clubId leaves the year out when unknown and keeps collisions distinct', () => {
  assert.equal(clubId('Brackwater Rovers', 1889, () => false), 'brackwater-rovers-1889')
  const taken = new Set(['brackwater-rovers'])
  assert.equal(clubId('Brackwater Rovers', null, (id) => taken.has(id)), 'brackwater-rovers-2')
  assert.equal(clubId('', null, () => false), '')
})

test('ids are at most 80 characters, cutting the slug at a hyphen when possible', () => {
  const long = 'a'.repeat(40) + ' ' + 'b'.repeat(40)
  const first = personId(long, 1990, () => false)
  assert.equal(first.length <= 80, true)
  assert.equal(first.endsWith('-1990'), true)
  const taken = new Set([first])
  const second = personId(long, 1990, (id) => taken.has(id))
  assert.equal(second.length <= 80, true)
  assert.equal(second.endsWith('-1990-2'), true)
  assert.equal(second.includes('--'), false)
  const noYear = clubId(long, null, () => false)
  assert.equal(noYear, 'a'.repeat(40))
  assert.equal(noYear.includes('--'), false)
  const wordy = 'alpha '.repeat(30)
  const id = personId(wordy, 2001, () => false)
  assert.equal(id.length <= 80, true)
  assert.equal(id.includes('--'), false)
  assert.equal(id.endsWith('-2001'), true)
})
