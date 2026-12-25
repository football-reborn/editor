import test from 'node:test'
import assert from 'node:assert/strict'

import { COUNTRY_CODES, COUNTRY_NAMES, HISTORIC_COUNTRIES, countryName } from '../src/i18n/countries.ts'

test('every country code of the schema has an English name and no other code does', () => {
  const codes = [...COUNTRY_CODES].sort()
  assert.deepEqual(Object.keys(COUNTRY_NAMES).sort(), codes)
  for (const code of COUNTRY_CODES) {
    const name = COUNTRY_NAMES[code]
    assert.equal(typeof name, 'string', code)
    assert.ok(name !== undefined && name.length > 0, code)
  }
})

test('no two living countries share a name', () => {
  const seen = new Map<string, string>()
  for (const code of COUNTRY_CODES) {
    if (HISTORIC_COUNTRIES.has(code)) continue
    const name = COUNTRY_NAMES[code]!
    assert.equal(seen.has(name), false, `${name}: ${seen.get(name)} and ${code}`)
    seen.set(name, code)
  }
})

test('countryName falls back to the code and names the schema codes', () => {
  assert.equal(countryName('ENG'), 'England')
  assert.equal(countryName('TUR'), 'Türkiye')
  assert.equal(countryName('ZZZ'), 'ZZZ')
})
