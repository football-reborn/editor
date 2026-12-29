import test from 'node:test'
import assert from 'node:assert/strict'

import { START, TABS } from '../src/app/screens.ts'
import { placeTitle } from '../src/app/place.ts'

test('the title names the start and open screens', () => {
  assert.equal(placeTitle(START), 'Football Reborn Editor')
  assert.equal(placeTitle(START, 'Made Up Almanac', 'Arlo Fenn'), 'Football Reborn Editor')
  assert.equal(placeTitle({ name: 'open' }), 'Open a DNA bank · Football Reborn Editor')
  assert.equal(placeTitle({ name: 'open' }, 'Made Up Almanac'), 'Open a DNA bank · Football Reborn Editor')
})

test('a tab names its label, the bank and the editor', () => {
  const labels = {
    people: 'People', clubs: 'Clubs', nations: 'Nations', almanac: 'Details', check: 'Check', export: 'Export',
  } as const
  for (const tab of TABS) {
    const screen = { name: 'almanac' as const, key: 'k', tab }
    assert.equal(placeTitle(screen, 'Made Up Almanac'), `${labels[tab]} · Made Up Almanac · Football Reborn Editor`)
    assert.equal(placeTitle(screen), `${labels[tab]} · Football Reborn Editor`)
    assert.equal(placeTitle(screen, '   '), `${labels[tab]} · Football Reborn Editor`)
  }
})

test('a record names the record, the bank and the editor, leaving out what is missing', () => {
  const screen = { name: 'record' as const, key: 'k', tab: 'people' as const, id: 'arlo-fenn-1990' }
  assert.equal(placeTitle(screen, 'Made Up Almanac', 'Arlo Fenn'), 'Arlo Fenn · Made Up Almanac · Football Reborn Editor')
  assert.equal(placeTitle(screen, 'Made Up Almanac'), 'Made Up Almanac · Football Reborn Editor')
  assert.equal(placeTitle(screen, null, 'Arlo Fenn'), 'Arlo Fenn · Football Reborn Editor')
  assert.equal(placeTitle(screen), 'Football Reborn Editor')
  assert.equal(placeTitle(screen, '', '  '), 'Football Reborn Editor')
})
