import test from 'node:test'
import assert from 'node:assert/strict'

import { EMPTY_PEOPLE_FILTERS, filterPeople, fold, peopleCount, peopleFilters } from '../src/app/filters.ts'
import {
  addOtherNationality, profilesOf, removeOtherNationality, setAppearanceField, setOptional, setProfile,
} from '../src/app/person-edit.ts'
import { clampRating, starsOfRating } from '../src/app/ratings.ts'
import { availableSection, sectionForPointer } from '../src/screens/person/sections.ts'
import type { PersonHead } from '../src/core/types.ts'

const head = (over: Partial<PersonHead>): PersonHead => ({
  id: 'person-1990', name: 'Person', born: 1990, nationality: 'ENG', role: null, position: null, stature: null,
  coach: false, referee: false, mainClub: null, teams: [], ...over,
})

const PEOPLE: PersonHead[] = [
  head({ id: 'emile-angstrom-1990', name: 'Émile Ångström', born: 1990, nationality: 'SWE', role: 'forward', position: 'CFW', stature: 200, mainClub: 'club-a' }),
  head({ id: 'ada-bell-1985', name: 'Ada Bell', born: 1985, nationality: 'ENG', role: 'defender', position: 'CDF', stature: 150, coach: true, mainClub: 'club-b' }),
  head({ id: 'carl-reed-1970', name: 'Carl Reed', born: 1970, nationality: 'ENG', referee: true }),
]

test('the search folds case and accents over name and id', () => {
  assert.equal(fold('Émile Ångström'), 'emile angstrom')
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, query: 'EMILE' }).map((p) => p.id), ['emile-angstrom-1990'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, query: 'angstrom-1990' }).map((p) => p.id), ['emile-angstrom-1990'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, query: 'émile' }).map((p) => p.id), ['emile-angstrom-1990'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, query: 'ångström' }).map((p) => p.id), ['emile-angstrom-1990'])
})

test('filters by profile, role, country and main club, and sorts', () => {
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, profile: 'player' }).map((p) => p.id), ['ada-bell-1985', 'emile-angstrom-1990'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, profile: 'coach' }).map((p) => p.id), ['ada-bell-1985'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, profile: 'referee' }).map((p) => p.id), ['carl-reed-1970'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, role: 'forward' }).map((p) => p.id), ['emile-angstrom-1990'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, country: 'ENG' }).map((p) => p.id), ['ada-bell-1985', 'carl-reed-1970'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, club: 'club-b' }).map((p) => p.id), ['ada-bell-1985'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, sort: 'stature' }).map((p) => p.id), ['emile-angstrom-1990', 'ada-bell-1985', 'carl-reed-1970'])
  assert.deepEqual(filterPeople(PEOPLE, { ...EMPTY_PEOPLE_FILTERS, sort: 'birth' }).map((p) => p.id), ['carl-reed-1970', 'ada-bell-1985', 'emile-angstrom-1990'])
})

test('the filter summary counts the panel filters and the count line names the people', () => {
  assert.deepEqual(peopleFilters(EMPTY_PEOPLE_FILTERS, (id) => id), { count: 0, summary: 'None set' })
  const summary = peopleFilters(
    { ...EMPTY_PEOPLE_FILTERS, profile: 'player', role: 'forward', country: 'SWE', club: 'club-a' },
    (id) => (id === 'club-a' ? 'Club A' : id),
  )
  assert.equal(summary.count, 4)
  assert.equal(summary.summary, 'Players · Forward · Sweden · Club A')
  assert.equal(peopleCount(1, 1), '1 person')
  assert.equal(peopleCount(2, 5), '2 of 5 people')
})

test('optional fields, appearance, nationalities and profiles leave no empty keys', () => {
  const doc = { name: { known: 'A' }, died: '2020', otherNationalities: ['FRA'], appearance: { build: 'lean' }, referee: {} }
  assert.deepEqual(setOptional(doc, ['died'], ''), { name: { known: 'A' }, otherNationalities: ['FRA'], appearance: { build: 'lean' }, referee: {} })
  assert.deepEqual(setAppearanceField(doc, 'build', undefined), { name: { known: 'A' }, died: '2020', otherNationalities: ['FRA'], referee: {} })
  const beard = setAppearanceField({ appearance: { beardStyle: 'full', beardColour: 'red' } }, 'beardStyle', 'none')
  assert.deepEqual(beard, { appearance: { beardStyle: 'none' } })
  const added = addOtherNationality(doc, 'ENG')
  assert.deepEqual(added.otherNationalities, ['FRA', 'ENG'])
  assert.equal(addOtherNationality(added, 'ENG'), added)
  const removed = removeOtherNationality({ otherNationalities: ['FRA'] }, 0)
  assert.equal(Object.hasOwn(removed, 'otherNationalities'), false)
  const player = setProfile({ born: '1990' }, 'player', true, { born: '1990', almanacYear: 2024, mainClub: 'club-a' })
  assert.deepEqual(profilesOf(player), ['player'])
  assert.equal(Object.hasOwn(setProfile(player, 'player', false, { born: '1990', almanacYear: 2024, mainClub: 'club-a' }), 'player'), false)
})

test('ratings map to their half-star value', () => {
  assert.equal(starsOfRating(0), 0.5)
  assert.equal(starsOfRating(13), 0.5)
  assert.equal(starsOfRating(14), 1)
  assert.equal(starsOfRating(32), 1)
  assert.equal(starsOfRating(33), 1.5)
  assert.equal(starsOfRating(242), 7)
  assert.equal(starsOfRating(255), 7)
  assert.equal(clampRating(-5), 0)
  assert.equal(clampRating(300), 255)
})

test('a JSON Pointer opens its section and a missing section falls back to Person', () => {
  assert.equal(sectionForPointer('/name/known'), 'person')
  assert.equal(sectionForPointer('/appearance/build'), 'person')
  assert.equal(sectionForPointer('/player/attributes/technical'), 'ratings')
  assert.equal(sectionForPointer('/player/career/0/club'), 'career')
  assert.equal(sectionForPointer('/player/honours/0'), 'honours')
  assert.equal(sectionForPointer('/coach/spells'), 'coach')
  assert.equal(sectionForPointer('/sources/0'), 'sources')
  assert.equal(sectionForPointer('/player/role'), 'player')
  assert.equal(availableSection('player', {}), 'person')
  assert.equal(availableSection('player', { player: {} }), 'player')
  assert.equal(availableSection('coach', { player: {} }), 'person')
  assert.equal(availableSection('coach', { coach: {} }), 'coach')
  assert.equal(availableSection('person'), 'person')
})
