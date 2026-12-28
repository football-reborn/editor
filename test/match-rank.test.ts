import test from 'node:test'
import assert from 'node:assert/strict'

import { rankMatches } from '../src/app/match-rank.ts'
import { fold } from '../src/app/filters.ts'
import { COUNTRY_CODES, countryName } from '../src/i18n/countries.ts'

const countries = [...COUNTRY_CODES].sort((a, b) => countryName(a).localeCompare(countryName(b)))
const countryMatches = (query: string): string[] => {
  const q = fold(query.trim())
  const found = countries.filter((code) => fold(countryName(code)).includes(q) || fold(code).includes(q))
  return rankMatches(query, found, (code) => ({ name: countryName(code), code }))
}

test('a name that starts with the text comes before one that only contains it', () => {
  const matches = countryMatches('b')
  assert.equal(matches[0], 'BAH')
  assert.equal(matches.includes('ALB'), true)
  assert.ok(matches.indexOf('BAH') < matches.indexOf('ALB'))
})

test('matches rank by name prefix, then exact or starting code, then the rest', () => {
  const items = [
    { name: 'Albania', code: 'ALB' },
    { name: 'Bahamas', code: 'BAH' },
    { name: 'Cuba', code: 'BAH' },
    { name: 'A Code', code: 'b' },
  ]
  const ranked = rankMatches('b', items, (item) => item)
  assert.deepEqual(ranked.map((item) => item.name), ['Bahamas', 'Cuba', 'A Code', 'Albania'])
  const byCode = rankMatches('fr', [
    { name: 'France', code: 'FRA' },
    { name: 'Faroe Islands', code: 'FRO' },
    { name: 'West Germany', code: 'FRG' },
    { name: 'Africa', code: 'AFR' },
  ], (item) => item)
  assert.deepEqual(byCode.map((item) => item.name), ['France', 'Faroe Islands', 'West Germany', 'Africa'])
})

test('an empty query keeps the given order and no match is dropped', () => {
  assert.deepEqual(rankMatches('', countries, (code) => ({ name: countryName(code), code })), countries)
  assert.equal(
    countryMatches('b').length,
    countries.filter((code) => fold(countryName(code)).includes('b') || code.toLowerCase().includes('b')).length,
  )
})
