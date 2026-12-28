import test from 'node:test'
import assert from 'node:assert/strict'

import {
  addOtherFormation, addTrophyToTeam, categoryMeanRating, categoryRatingOf, changePlayerRole, hasTrophy, meanRating,
  nextCareerRow, nextSeason, otherFormationsOf, otherPositionsOf, removeOtherFormation, setAllAttributes, setAttribute,
  setCategoryRating, setOptional, setOtherPosition, setTeamChoice, teamFolderOf, trophiesOfTeam, unknownFieldsOf,
} from '../src/app/person-edit.ts'
import type { Doc } from '../src/core/types.ts'

const player: Doc = {
  role: 'forward', mainPosition: 'CFW', foot: 'right', stature: 128, primeYear: 2017, mainClub: 'club-a',
  otherPositions: [{ position: 'LFW', level: 3 }], attributes: { technical: { ballControl: 100 } },
}

test('changing role to or from goalkeeper adjusts the main position in the same change', () => {
  const keeper = changePlayerRole({ ...player, otherPositions: [{ position: 'GK', level: 2 }] }, 'goalkeeper')
  assert.equal(keeper.role, 'goalkeeper')
  assert.equal(keeper.mainPosition, 'GK')
  assert.equal(otherPositionsOf(keeper).some((row) => row.position === 'GK'), false)
  const defender = changePlayerRole(keeper, 'defender')
  assert.equal(defender.role, 'defender')
  assert.equal(defender.mainPosition, 'CDF')
  const midfielder = changePlayerRole({ ...player, mainPosition: 'GK' }, 'midfielder')
  assert.equal(midfielder.mainPosition, 'CMF')
  const forward = changePlayerRole({ ...player, mainPosition: 'CDF' }, 'forward')
  assert.equal(forward.mainPosition, 'CDF')
})

test('a new career row proposes the season after the last with an empty club', () => {
  assert.equal(nextSeason('1998'), '1999')
  assert.equal(nextSeason('1998/99'), '1999/00')
  assert.equal(nextSeason('1999/00'), '2000/01')
  assert.equal(nextSeason('nope'), '')
  assert.deepEqual(nextCareerRow([{ season: '1998/99', club: 'club-a' }], 'club-b'), { season: '1999/00' })
  assert.deepEqual(nextCareerRow([{ season: '2001', clubName: 'Outside FC' }], 'club-b'), { season: '2002' })
  assert.deepEqual(nextCareerRow([], 'club-b', '2024'), {})
  assert.deepEqual(nextCareerRow([]), {})
})

test('a team choice sets one key and removes the other', () => {
  assert.deepEqual(setTeamChoice({ season: '2020', clubName: 'Outside FC' }, 'club', 'club-a'), { season: '2020', club: 'club-a' })
  assert.deepEqual(setTeamChoice({ season: '2020', club: 'club-a' }, 'clubName', 'Outside FC'), { season: '2020', clubName: 'Outside FC' })
  assert.deepEqual(setTeamChoice({ from: 2004, team: 'ENG' }, 'teamName', 'Island XI'), { from: 2004, teamName: 'Island XI' })
  assert.deepEqual(setTeamChoice({ from: 2004, team: 'ENG' }, 'team', ''), { from: 2004 })
})

test('trophies of a team and adding one to its file', () => {
  const doc: Doc = { trophies: [{ competition: 'Cup', season: '2020' }, { competition: 1 }, 'bad'] }
  assert.deepEqual(trophiesOfTeam(doc), [{ competition: 'Cup', season: '2020' }])
  assert.equal(trophiesOfTeam(null).length, 0)
  assert.equal(hasTrophy(doc, 'Cup', '2020'), true)
  assert.equal(hasTrophy(doc, 'Cup', '2021'), false)
  const added = addTrophyToTeam(doc, 'League', '2021')
  assert.deepEqual(trophiesOfTeam(added), [{ competition: 'Cup', season: '2020' }, { competition: 'League', season: '2021' }])
  assert.equal(addTrophyToTeam(doc, 'Cup', '2020'), doc)
  assert.deepEqual(addTrophyToTeam(null, 'Cup', '2022'), { trophies: [{ competition: 'Cup', season: '2022' }] })
  assert.equal(addTrophyToTeam(doc, '', '2020'), doc)
  assert.equal(teamFolderOf('ENG'), 'nations')
  assert.equal(teamFolderOf('club-a'), 'clubs')
})

test('emptied optionals, lists and objects leave their keys', () => {
  const doc: Doc = { name: { known: 'A' }, died: '2020', tags: [], appearance: { build: 'lean' } }
  assert.equal(Object.hasOwn(setOptional(doc, ['died'], ''), 'died'), false)
  assert.equal(Object.hasOwn(setOptional(doc, ['tags'], []), 'tags'), false)
  assert.equal(Object.hasOwn(setOptional(doc, ['appearance'], {}), 'appearance'), false)
  assert.deepEqual(setOptional(doc, ['born'], '1990'), { ...doc, born: '1990' })
  assert.equal(Object.hasOwn(setOtherPosition({ ...player, otherPositions: [{ position: 'LFW', level: 2 }] }, 'LFW', 0), 'otherPositions'), false)
  assert.deepEqual(setOtherPosition(player, 'RWF', 2).otherPositions, [{ position: 'LFW', level: 3 }, { position: 'RWF', level: 2 }])
  assert.equal(Object.hasOwn(setCategoryRating({ ...player, categories: { technical: 100 } }, 'technical', undefined), 'categories'), false)
  assert.equal(categoryRatingOf(setCategoryRating(player, 'technical', 120), 'technical'), 120)
  assert.equal(Object.hasOwn(removeOtherFormation({ formation: '4-4-2', otherFormations: ['4-3-3'] }, 0), 'otherFormations'), false)
  assert.deepEqual(otherFormationsOf(addOtherFormation({ formation: '4-4-2' }, '4-3-3')), ['4-3-3'])
  assert.equal(addOtherFormation({ formation: '4-4-2' }, '4-4-2').otherFormations, undefined)
})

test('attributes, means and the read-only unknown fields', () => {
  const updated = setAttribute(player, 'technical', 'ballControl', 150)
  assert.equal(((updated.attributes as Doc).technical as Doc).ballControl, 150)
  const all = setAllAttributes(player, 'technical', 140)
  assert.equal(((all.attributes as Doc).technical as Doc).ballControl, 140)
  assert.equal(categoryMeanRating({ attributes: { technical: { ballControl: 100, dribbling: 200 } } }, 'technical'), 30)
  assert.equal(meanRating([100, 200]), 150)
  assert.equal(meanRating([]), 0)
  const doc: Doc = {
    name: { known: 'A', extra: 1 }, born: '1990', nationality: 'ENG', future: true,
    extensions: { app: { note: 'kept' } }, player: { role: 'forward', future: 2, career: [{ season: '2020', extra: 3 }] },
  }
  assert.deepEqual(unknownFieldsOf(doc), {
    future: true, extensions: { app: { note: 'kept' } }, name: { extra: 1 }, player: { future: 2, career: { '0': { extra: 3 } } },
  })
})

test('the level of another position changes in its own row and keeps its unknown fields', () => {
  const player = { mainPosition: 'CFW', otherPositions: [{ position: 'LWF', level: 2, extensions: { x: 1 } }, { position: 'RWF', level: 3 }] }
  assert.deepEqual(setOtherPosition(player, 'LWF', 4).otherPositions, [
    { position: 'LWF', level: 4, extensions: { x: 1 } }, { position: 'RWF', level: 3 },
  ])
  assert.deepEqual(setOtherPosition(player, 'LWF', 0).otherPositions, [{ position: 'RWF', level: 3 }])
})
