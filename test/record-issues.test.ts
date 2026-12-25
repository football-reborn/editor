import test from 'node:test'
import assert from 'node:assert/strict'

import { recordIssues } from '../src/app/record-issues.ts'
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
