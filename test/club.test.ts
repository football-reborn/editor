import test from 'node:test'
import assert from 'node:assert/strict'

import { normaliseColour } from '../src/app/colour.ts'
import {
  clubIdHasYear, clubIdProblem, crestValues, newClubDoc, proposeClubId, setClubColour, setPlayable,
} from '../src/app/club-edit.ts'
import { validateFiles } from '../src/core/format.ts'
import type { ClubHead, Doc, PersonHead } from '../src/core/types.ts'
import { addTrophy, changeHonours, changeTrophy, removeTrophy, seasonProblem, trophiesOf } from '../src/app/trophy-edit.ts'
import {
  mainClubsWithoutArea, proposeAreaId, removeAreaEverywhere, renameAreaEverywhere,
} from '../src/app/manifest-edit.ts'

const manifest: Doc = {
  formatVersion: '1.2', kind: 'almanac', name: 'Test Almanac', year: 2024,
  areas: [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }],
}

test('a new club document validates and its id follows the founding year', () => {
  const doc = newClubDoc({
    name: 'Harbour Town', country: 'ENG', founded: '1900', primary: '#AABBCC', secondary: '#DDEEFF', area: 'north',
  })
  assert.deepEqual(doc, {
    name: 'Harbour Town', country: 'ENG', founded: '1900',
    colours: { primary: '#aabbcc', secondary: '#ddeeff' }, area: 'north',
  })
  assert.equal(Object.hasOwn(doc, 'playable'), false)
  const { refusals } = validateFiles({
    manifest,
    people: new Map(),
    clubs: new Map([['harbour-town-1900', doc]]),
    nations: new Map(),
  }, { build: false })
  assert.deepEqual(refusals, [])
  assert.equal(proposeClubId('Harbour Town', '1900', () => false), 'harbour-town-1900')
  assert.equal(proposeClubId('Harbour Town', '', () => false), 'harbour-town')
  assert.equal(clubIdProblem('', '1900', () => false), 'required')
  assert.equal(clubIdProblem('Harbour Town 1900', '1900', () => false), 'rule')
  assert.equal(clubIdProblem('harbour-town-1901', '1900', () => false), 'year')
  assert.equal(clubIdProblem('harbour-town-1900', '1900', (id) => id === 'harbour-town-1900'), 'taken')
  assert.equal(clubIdProblem('harbour-town-1900', '1900', () => false), null)
  assert.equal(clubIdProblem('harbour-town-1900', '', () => false), null)
  assert.equal(clubIdHasYear('harbour-town-1900'), true)
  assert.equal(clubIdHasYear('harbour-town-1900-2'), true)
  assert.equal(clubIdHasYear('harbour-town'), false)
  const noYear = newClubDoc({ name: 'No Year', country: 'ENG' })
  assert.deepEqual(noYear, { name: 'No Year', country: 'ENG' })
  const off = setPlayable(doc, false)
  assert.equal(off.playable, false)
  assert.equal(Object.hasOwn(setPlayable(off, true), 'playable'), false)
})

test('changing a trophy is carried into the people honours that refer to it', () => {
  const oldTrophy = { competition: 'Old Cup', season: '2000' }
  const newTrophy = { competition: 'New Cup', season: '2001' }
  const club: Doc = { name: 'Club', country: 'ENG', trophies: [oldTrophy, { competition: 'Other Cup', season: '2002' }] }
  const changed = changeTrophy(club, oldTrophy, newTrophy)
  assert.deepEqual(trophiesOf(changed), [newTrophy, { competition: 'Other Cup', season: '2002' }])
  const person: Doc = {
    name: { known: 'Person' },
    player: { honours: [{ team: 'club-a', ...oldTrophy, note: 'keep' }, { team: 'club-a', competition: 'Other Cup', season: '2002' }] },
    coach: { honours: [{ team: 'club-a', ...oldTrophy }] },
  }
  const next = changeHonours(person, 'club-a', oldTrophy, newTrophy)
  const playerHonours = (next.player as Doc).honours as Doc[]
  assert.deepEqual(playerHonours[0], { team: 'club-a', ...newTrophy, note: 'keep' })
  assert.equal(playerHonours[1].competition, 'Other Cup')
  assert.deepEqual(((next.coach as Doc).honours as Doc[])[0], { team: 'club-a', ...newTrophy })
  assert.equal(changeHonours(person, 'other-team', oldTrophy, newTrophy), person)
  assert.equal(changeHonours(person, 'club-a', { competition: 'Missing', season: '2000' }, newTrophy), person)
  const added = addTrophy(club, 'Third Cup', '2003')
  assert.equal(trophiesOf(added).length, 3)
  assert.equal(addTrophy(club, 'Old Cup', '2000'), club)
  const removed = removeTrophy({ trophies: [oldTrophy] }, oldTrophy)
  assert.equal(Object.hasOwn(removed, 'trophies'), false)
})

test('removing and renaming an area changes the clubs that name it', () => {
  const clubs = new Map<string, Doc>([
    ['club-a', { name: 'A', country: 'ENG', area: 'north' }],
    ['club-b', { name: 'B', country: 'ENG', area: 'south' }],
    ['club-c', { name: 'C', country: 'ENG' }],
  ])
  const removed = removeAreaEverywhere(manifest, 'north', clubs)
  assert.deepEqual(removed.manifest.areas, [{ id: 'south', name: 'Southern League' }])
  assert.equal(Object.hasOwn(removed.clubs.get('club-a')!, 'area'), false)
  assert.equal(removed.clubs.get('club-b')!.area, 'south')
  assert.equal(removed.changed, 1)
  const renamed = renameAreaEverywhere(manifest, 'south', 'south-2', clubs)
  assert.equal((renamed.manifest.areas as Doc[])[1].id, 'south-2')
  assert.equal(renamed.clubs.get('club-b')!.area, 'south-2')
  assert.equal(renamed.clubs.get('club-a')!.area, 'north')
  assert.equal(renamed.changed, 1)
  assert.equal(proposeAreaId('Northern League', () => false), 'northern-league')
  assert.equal(proposeAreaId('Northern League', (id) => id === 'northern-league'), 'northern-league-2')
  const head = (id: string, area: string | null, playable = true): ClubHead => ({
    id, name: id, country: 'ENG', founded: null, area, playable, primary: null, secondary: null,
  })
  const person = (mainClub: string | null): PersonHead => ({
    id: 'p-1990', name: 'P', born: 1990, nationality: 'ENG', role: null, position: null, stature: null,
    coach: false, referee: false, mainClub, teams: mainClub ? [mainClub] : [],
  })
  const missing = mainClubsWithoutArea(
    [head('a', null), head('b', 'north'), head('c', null), head('d', null, false)],
    [person('a'), person('b'), person('c'), person('d')],
  )
  assert.deepEqual(missing.map((club) => club.id), ['a', 'c'])
})

test('colours normalise to lower-case #rrggbb', () => {
  assert.equal(normaliseColour('#AABBCC'), '#aabbcc')
  assert.equal(normaliseColour(' #AbCdEf '), '#abcdef')
  assert.equal(normaliseColour('abc'), '#aabbcc')
  assert.equal(normaliseColour('#abc'), '#aabbcc')
  assert.equal(normaliseColour('nope'), null)
  assert.equal(normaliseColour('#abcd'), null)
  assert.equal(normaliseColour(''), null)
  const doc: Doc = { name: 'Club', colours: { primary: '#112233', secondary: '#FFFFFF' } }
  assert.deepEqual(setClubColour(doc, 'secondary', '#AABBCC').colours, { primary: '#112233', secondary: '#aabbcc' })
  assert.deepEqual(setClubColour(doc, 'secondary', '').colours, { primary: '#112233' })
  assert.equal(Object.hasOwn(setClubColour(doc, 'primary', ''), 'colours'), false)
  const crest = crestValues({ colours: { primary: '#112233', secondary: '#ffffff' }, crest: { partition: 'chief', charge: 'leo' } }, 'x')
  assert.deepEqual(crest, { primary: '#112233', secondary: '#ffffff', partition: 'chief', charge: 'leo' })
})

test('a season is a year or two following years', () => {
  assert.equal(seasonProblem(''), 'required')
  assert.equal(seasonProblem('   '), 'required')
  assert.equal(seasonProblem('1998'), null)
  assert.equal(seasonProblem('1998/99'), null)
  assert.equal(seasonProblem(' 1999/00 '), null)
  assert.equal(seasonProblem('1998/00'), 'format')
  assert.equal(seasonProblem('1998/9'), 'format')
  assert.equal(seasonProblem('nope'), 'format')
})
