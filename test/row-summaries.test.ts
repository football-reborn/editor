// The one-line summaries of the row editors and the row a JSON pointer names.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  awardSummary, careerSummary, honourSummary, nationalCareerSummary, rowIndexForPointer, spellSummary,
} from '../src/app/row-summaries.ts'
import type { ClubHead } from '../src/core/types.ts'

const club = (id: string, name: string): ClubHead => ({
  id, name, country: 'ENG', founded: null, area: null, playable: true, primary: null, secondary: null,
})

const CLUBS = [club('rivermere-athletic-1905', 'Rivermere Athletic'), club('harbour-town-1900', 'Harbour Town')]

test('a club career row names the club from the bank and adds Loan when set', () => {
  assert.equal(
    careerSummary({ season: '2006/07', club: 'rivermere-athletic-1905', apps: 12, goals: 3 }, CLUBS),
    '2006/07 · Rivermere Athletic · 12 apps, 3 goals',
  )
  assert.equal(
    careerSummary({ season: '2007/08', club: 'outside-1900', apps: 1, goals: 0, loan: true }, CLUBS),
    '2007/08 · outside-1900 · 1 app, 0 goals · Loan',
  )
  assert.equal(
    careerSummary({ season: '2008', clubName: 'Outside FC', conceded: 4 }, CLUBS),
    '2008 · Outside FC · 4 conceded',
  )
  assert.equal(careerSummary({}, CLUBS), 'New row')
})

test('a national career row shows the years, country, squad and caps', () => {
  assert.equal(
    nationalCareerSummary({ team: 'ENG', from: 2004, to: 2010, caps: 20, goals: 4 }),
    '2004–2010 · England · 20 caps, 4 goals',
  )
  assert.equal(
    nationalCareerSummary({ teamName: 'Island XI', squad: 'U21', from: 2006, caps: 1 }),
    '2006 · Island XI · U21 · 1 cap',
  )
  assert.equal(nationalCareerSummary({ team: 'ENG', from: 2004, to: 2004, caps: 2 }), '2004 · England · 2 caps')
  assert.equal(nationalCareerSummary({}), 'New row')
})

test('honour, award and spell rows have their own one-line summaries', () => {
  assert.equal(
    honourSummary({ team: 'rivermere-athletic-1905', competition: 'Made Up Cup', season: '2020' }, CLUBS),
    'Made Up Cup · 2020 · Rivermere Athletic',
  )
  assert.equal(
    honourSummary({ team: 'ENG', competition: 'Made Up Cup', season: '2021' }, CLUBS),
    'Made Up Cup · 2021 · England',
  )
  assert.equal(honourSummary({}, CLUBS), 'New row')
  assert.equal(awardSummary({ name: 'Best Young Player', season: '2009/10' }), 'Best Young Player · 2009/10')
  assert.equal(awardSummary({}), 'New row')
  assert.equal(
    spellSummary({ team: 'harbour-town-1900', from: 2000, to: 2005 }, CLUBS),
    '2000–2005 · Harbour Town',
  )
  assert.equal(
    spellSummary({ team: 'ENG', from: 2010, caretaker: true }, CLUBS),
    '2010 · England · Caretaker',
  )
  assert.equal(spellSummary({}, CLUBS), 'New row')
})

test('a JSON pointer names the row under a list pointer', () => {
  assert.equal(rowIndexForPointer('/player/career', '/player/career/0/season'), 0)
  assert.equal(rowIndexForPointer('/player/career', '/player/career/12'), 12)
  assert.equal(rowIndexForPointer('/player/career', '/player/career/0x/season'), null)
  assert.equal(rowIndexForPointer('/player/career', '/player/career'), null)
  assert.equal(rowIndexForPointer('/player/career', '/player/nationalTeam/0/team'), null)
  assert.equal(rowIndexForPointer('/player/career', '/coach/spells/0/team'), null)
  assert.equal(rowIndexForPointer(undefined, '/player/career/0/season'), null)
})
