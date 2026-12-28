import test from 'node:test'
import assert from 'node:assert/strict'

import { issueText } from '../src/app/issue-text.ts'
import { recordIssues } from '../src/app/record-issues.ts'
import { en } from '../src/i18n/en.ts'
import type { Doc } from '../src/core/types.ts'
import { fixtureContent } from './fixture.ts'

test('a valid person has no issues and only its own file is returned', () => {
  const content = fixtureContent()
  const doc = content.people.get('arlo-fenn-1990')!
  assert.deepEqual(recordIssues('people', 'arlo-fenn-1990', doc, content), [])
  const club = content.clubs.get('ashford-vale-1901')!
  assert.deepEqual(recordIssues('clubs', 'ashford-vale-1901', club, content), [])
  const nation = content.nations.get('ENG')!
  assert.deepEqual(recordIssues('nations', 'ENG', nation, content), [])
})

test('issues of other files are filtered out and the record refusals keep their order', () => {
  const content = fixtureContent()
  content.manifest.name = ''
  const doc: Doc = { ...content.people.get('arlo-fenn-1990')!, nationality: 'XXX' }
  const issues = recordIssues('people', 'arlo-fenn-1990', doc, content)
  assert.equal(issues.every((issue) => issue.file === 'people/arlo-fenn-1990.json'), true)
  assert.deepEqual(issues.map((issue) => [issue.code, issue.pointer]), [['country', '/nationality']])
})

test('a missing club or nation is reported on the person that refers to it', () => {
  const content = fixtureContent()
  const doc: Doc = {
    name: { known: 'Test Person' },
    born: '1990-01-01',
    nationality: 'ENG',
    player: {
      role: 'forward', mainPosition: 'CFW', foot: 'right', stature: 128, primeYear: 2017,
      mainClub: 'missing-club-1900',
      attributes: content.people.get('arlo-fenn-1990')!.player instanceof Object
        ? (content.people.get('arlo-fenn-1990')!.player as Doc).attributes
        : {},
    },
  }
  const issues = recordIssues('people', 'test-person-1990', doc, content)
  assert.ok(issues.some((issue) => issue.code === 'dangling-ref' && issue.pointer === '/player/mainClub'))
  const contentWithoutNation = fixtureContent()
  contentWithoutNation.nations.delete('ENG')
  const withHonour: Doc = { ...content.people.get('arlo-fenn-1990')! }
  const honourIssues = recordIssues('people', 'arlo-fenn-1990', withHonour, contentWithoutNation)
  assert.ok(honourIssues.some((issue) => issue.code === 'dangling-ref' && issue.pointer === '/player/honours/0/team'))
})

test('a refusal names its place in the form and says what is wrong in plain words', () => {
  assert.deepEqual(issueText({ code: 'missing-field', pointer: '/player/mainClub' }), { where: 'Player · Main club', text: 'Fill it in' })
  assert.deepEqual(issueText({ code: 'season', pointer: '/player/career/0/season' }), {
    where: 'Career · row 1 · Season', text: 'A season is not written as 1998 or 1998/99.',
  })
  assert.deepEqual(issueText({ code: 'one-of', pointer: '/player/career/0' }), { where: 'Career · row 1', text: 'Choose or type the club' })
  assert.deepEqual(issueText({ code: 'one-of', pointer: '/coach/spells/0' }), { where: 'Coach · row 1', text: 'Choose or type the team' })
  assert.deepEqual(issueText({ code: 'one-of', pointer: '/player/nationalTeam/0' }), { where: 'Career · National team · row 1', text: 'Choose or type the team' })
  assert.deepEqual(issueText({ code: 'dangling-ref', pointer: '/player/honours/0/team' }), {
    where: 'Honours · row 1 · Team', text: 'A team named here is not in the DNA bank.',
  })
  assert.deepEqual(issueText({ code: 'colour', pointer: '/kits/0/home/shirt' }), {
    where: 'Kits · Era 1 · Home', text: 'A colour is not written as #rrggbb.',
  })
  assert.deepEqual(issueText({ code: 'kit', pointer: '/kits/1' }), { where: 'Kits · Era 2', text: 'A kit era is not valid.' })
})

test('issue words cover people, clubs and nations and fall back to the section', () => {
  assert.equal(issueText({ code: 'missing-field', pointer: '/name/known', kind: 'people' }).where, 'Person · Known name')
  assert.equal(issueText({ code: 'missing-field', pointer: '/name', kind: 'people' }).where, 'Person · Names')
  assert.equal(issueText({ code: 'missing-field', pointer: '/name', kind: 'clubs' }).where, 'Club · Name')
  assert.equal(issueText({ code: 'country', pointer: '/nationality', kind: 'people' }).where, 'Person · Nationality')
  assert.equal(issueText({ code: 'country', pointer: '/country', kind: 'clubs' }).where, 'Club · Country')
  assert.equal(issueText({ code: 'missing-field', pointer: '/trophies/0/season', kind: 'nations' }).where, 'Trophies · row 1 · Season')
  assert.equal(issueText({ code: 'source', pointer: '/sources/0/reference', kind: 'clubs' }).where, 'Sources · row 1 · Reference')
  assert.equal(issueText({ code: 'position', pointer: '/player/otherPositions/0/position' }).where, 'Player · Other positions · row 1 · Position')
  assert.equal(issueText({ code: 'coach', pointer: '/coach/characteristics/mentality' }).where, 'Coach · Mentality')
  assert.equal(issueText({ code: 'rating-range', pointer: '/player/attributes/technical/ballControl' }).where, 'Ratings · Ball control')
  assert.equal(issueText({ code: 'rating-range', pointer: '/player/categories/physical' }).where, 'Ratings · Physical rating')
  assert.equal(issueText({ code: 'type', pointer: '/player/nope' }).where, 'Player')
  assert.equal(issueText({ code: 'type', pointer: '/nope' }).where, 'Person')
  assert.equal(issueText({ code: 'type', pointer: '/nope', kind: 'clubs' }).where, 'Club')
  assert.equal(issueText({ code: 'type', pointer: '/trophies/0/nope' }).where, 'Trophies · row 1')
  assert.equal(issueText({ code: 'type', pointer: '/player/nope' }).where.includes('/'), false)
})

test('issue copy avoids the validator jargon', () => {
  for (const [key, value] of Object.entries(en)) {
    if (!key.startsWith('issue.')) continue
    assert.equal(/\b(field|reference|manifest)\b/i.test(value), false, key)
    assert.equal(value.includes('row needs exactly one'), false, key)
  }
})
