import test from 'node:test'
import assert from 'node:assert/strict'

import { otherPositionChoices } from '../src/app/person-edit.ts'
import { slotPlaces } from '../src/app/pitch.ts'
import { ratingCategoryOfPointer } from '../src/app/ratings.ts'

test('other position choices keep the positions with a level apart from the rest', () => {
  const available = ['LDF', 'CDF', 'RDF', 'LMF']
  const others = [{ position: 'CDF', level: 3 }, { position: 'LMF', level: 0 }, { position: 'GK', level: 2 }]
  assert.deepEqual(otherPositionChoices(available, others), {
    withLevel: ['CDF'],
    rest: ['LDF', 'RDF', 'LMF'],
  })
  assert.deepEqual(otherPositionChoices([], others), { withLevel: [], rest: [] })
})

test('a rating group is named by a pointer into attributes or categories', () => {
  const categories = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping', 'intangibles']
  assert.equal(ratingCategoryOfPointer('/player/attributes/technical', categories), 'technical')
  assert.equal(ratingCategoryOfPointer('/player/attributes/technical/ballControl', categories), 'technical')
  assert.equal(ratingCategoryOfPointer('/player/categories/physical', categories), 'physical')
  assert.equal(ratingCategoryOfPointer('/player/attributes/unknown', categories), null)
  assert.equal(ratingCategoryOfPointer('/player/role', categories), null)
  assert.equal(ratingCategoryOfPointer('/coach/attributes/technical', categories), null)
})

test('every pitch slot keeps its own lane when other slots are missing', () => {
  const across = (slots: string[]) => slotPlaces(slots).map(([x]) => x)
  assert.deepEqual(across(['LDF', 'CDF', 'RDF']), [9, 34, 59])
  assert.deepEqual(across(['CDF', 'RDF']), [34, 59])
  assert.deepEqual(across(['RDF']), [59])
  assert.deepEqual(across(['LDF', 'CDF']), [9, 34])
  assert.deepEqual(across(['LIB']), [34])
  assert.deepEqual(across(['GK']), [34])
  const places = slotPlaces(['GK', 'CDF', 'RDF', 'CFW'])
  assert.deepEqual(places.map(([, y]) => y), [98.5, 72.5, 72.5, 17])
})
