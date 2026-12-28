import test from 'node:test'
import assert from 'node:assert/strict'

import { validateFiles } from '../src/core/format.ts'
import type { Doc } from '../src/core/types.ts'
import {
  bornProblem, bornYear, defaultAttributes, defaultPlayerBlock, idRuleProblem, newPersonDoc, primeYearFor, proposePersonId, smallestProfile,
} from '../src/app/new-person.ts'
import { ATTRIBUTES } from '../src/app/schema-values.ts'

const manifest: Doc = { formatVersion: '1.2', kind: 'almanac', name: 'Test Almanac', year: 2024 }
const club: Doc = { name: 'Harbour Town', country: 'ENG', founded: '1900' }
const clubId = 'harbour-town-1900'

test('a new player validates beside its club and has the default ratings', () => {
  const born = '1990-03-14'
  const doc: Doc = {
    ...newPersonDoc({ known: ' Test Person ', born, nationality: 'ENG' }),
    player: smallestProfile('player', { born, almanacYear: 2024, mainClub: clubId }),
  }
  const player = doc.player as Doc
  assert.equal(player.foot, 'right')
  assert.equal(player.stature, 128)
  assert.equal(player.primeYear, 2017)
  assert.equal(player.mainPosition, 'CFW')
  const attributes = player.attributes as Doc
  for (const category of Object.keys(ATTRIBUTES)) {
    for (const key of ATTRIBUTES[category]!) {
      assert.equal((attributes[category] as Doc)[key], category === 'goalkeeping' ? 7 : 100, `${category}.${key}`)
    }
  }
  const { refusals } = validateFiles({
    manifest,
    people: new Map([['test-person-1990', doc]]),
    clubs: new Map([[clubId, club]]),
    nations: new Map(),
  }, { build: false })
  assert.deepEqual(refusals, [])
})

test('a goalkeeper has 100 in goalkeeping and only GK as the main position', () => {
  const player = defaultPlayerBlock({
    born: '1995', almanacYear: 2024, mainClub: clubId, role: 'goalkeeper', mainPosition: 'CFW',
  })
  assert.equal(player.mainPosition, 'GK')
  const goalkeeping = (player.attributes as Doc).goalkeeping as Doc
  assert.equal(goalkeeping.reflexes, 100)
  assert.equal(((player.attributes as Doc).technical as Doc).ballControl, 100)
  const outfield = defaultAttributes('forward').goalkeeping as Doc
  assert.equal(outfield.reflexes, 7)
})

test('a new person holds no profile, and can then hold more than one', () => {
  const person = newPersonDoc({ known: 'Coach Test', born: '1970', nationality: 'ENG' })
  assert.deepEqual(person, { name: { known: 'Coach Test' }, born: '1970', nationality: 'ENG' })
  const input = { born: '1970', almanacYear: 2024, mainClub: clubId }
  const refusals = (doc: Doc, clubs = new Map([[clubId, club]])) =>
    validateFiles({ manifest, people: new Map([['coach-test-1970', doc]]), clubs, nations: new Map() }, { build: false }).refusals
  assert.deepEqual(refusals(person, new Map()).map((r) => r.code), ['profile'])
  const coach = { ...person, coach: smallestProfile('coach', input) }
  assert.deepEqual(coach.coach, { stature: 128 })
  assert.deepEqual(refusals(coach, new Map()), [])
  assert.deepEqual(refusals({ ...person, referee: smallestProfile('referee', input) }, new Map()), [])
  assert.deepEqual(refusals({ ...coach, player: smallestProfile('player', input) }), [])
  // switched on in the record, a player profile has no club yet and the one issue points at that field
  const noClub = refusals({ ...person, player: smallestProfile('player', { ...input, mainClub: '' }) }, new Map())
  assert.deepEqual(noClub.map((r) => r.pointer), ['/player/mainClub'])
})

test('prime year is birth + 27, capped by the almanac year and at least birth + 14', () => {
  assert.equal(primeYearFor(1990, 2024), 2017)
  assert.equal(primeYearFor(2005, 2024), 2024)
  assert.equal(primeYearFor(1995, 2000), 2009)
})

test('born, id proposal and id rule checks', () => {
  assert.equal(bornProblem(''), 'required')
  assert.equal(bornProblem('1990-13'), 'format')
  assert.equal(bornProblem('1990-02-30'), 'format')
  assert.equal(bornProblem('1990-02-28'), null)
  assert.equal(bornYear('1990-03-14'), 1990)
  assert.equal(bornYear('nope'), null)
  assert.equal(proposePersonId('Test Person', '1990-03-14', () => false), 'test-person-1990')
  const taken = (id: string): boolean => id === 'test-person-1990'
  assert.equal(idRuleProblem('', '1990', () => false), 'required')
  assert.equal(idRuleProblem('Test Person 1990', '1990', () => false), 'rule')
  assert.equal(idRuleProblem('test-person-1991', '1990', () => false), 'year')
  assert.equal(idRuleProblem('test-person-1990', '1990', taken), 'taken')
  assert.equal(idRuleProblem('test-person-1990', '1990', () => false), null)
})
