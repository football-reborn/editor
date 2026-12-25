import test from 'node:test'
import assert from 'node:assert/strict'

import { clubHead, nationHead, personHead, refsOf, replaceTeam } from '../src/core/heads.ts'
import type { Doc } from '../src/core/types.ts'

const person: Doc = {
  name: { known: 'Dario Selvanotte', given: 'Dario' },
  born: '1979-04-02',
  nationality: 'ITA',
  referee: {},
  player: {
    role: 'forward',
    mainPosition: 'CFW',
    stature: 210,
    mainClub: 'brackwater-rovers-1889',
    career: [
      { season: '1998/99', club: 'brackwater-rovers-1889' },
      { season: '2001/02', club: 'sporting-valdenza-1921' },
      { season: '2003/04', clubName: 'Somewhere Else' },
    ],
    honours: [
      { team: 'brackwater-rovers-1889', competition: 'League Cup', season: '2000/01' },
      { team: 'ITA', competition: 'World Cup', season: '2006' },
    ],
  },
  coach: {
    stature: 180,
    spells: [
      { team: 'sporting-valdenza-1921', from: 2008, to: 2011 },
      { team: 'brackwater-rovers-1889', from: 2012 },
    ],
    honours: [{ team: 'brackwater-rovers-1889', competition: 'League Cup', season: '2013/14' }],
  },
  extensions: { myApp: { note: 'keep me' } },
  unknownField: 7,
}

test('personHead reads malformed or missing fields safely', () => {
  assert.deepEqual(personHead('x', {}), {
    id: 'x', name: 'x', born: null, nationality: '', role: null, position: null, stature: null,
    coach: false, referee: false, mainClub: null, teams: [],
  })
  const odd = personHead('odd', { name: 'bad', born: 1931, nationality: 5, player: 'no', coach: {}, referee: true })
  assert.equal(odd.name, 'odd')
  assert.equal(odd.born, null)
  assert.equal(odd.nationality, '')
  assert.equal(odd.coach, true)
  assert.equal(odd.referee, false)
  assert.deepEqual(odd.teams, [])
})

test('personHead summarizes the known person', () => {
  const head = personHead('dario-selvanotte-1979', person)
  assert.equal(head.name, 'Dario Selvanotte')
  assert.equal(head.born, 1979)
  assert.equal(head.nationality, 'ITA')
  assert.equal(head.role, 'forward')
  assert.equal(head.position, 'CFW')
  assert.equal(head.stature, 210)
  assert.equal(head.coach, true)
  assert.equal(head.referee, true)
  assert.equal(head.mainClub, 'brackwater-rovers-1889')
  assert.deepEqual(head.teams, ['brackwater-rovers-1889', 'sporting-valdenza-1921', 'ITA'])
})

test('clubHead and nationHead summarize untrusted docs', () => {
  assert.deepEqual(clubHead('c', {}), {
    id: 'c', name: 'c', country: '', founded: null, area: null, playable: true, primary: null, secondary: null,
  })
  assert.deepEqual(clubHead('brackwater-rovers-1889', {
    name: 'Brackwater Rovers', country: 'ENG', founded: '1889', area: 'north',
    playable: false, colours: { primary: '#112233', secondary: '#ffffff' },
  }), {
    id: 'brackwater-rovers-1889', name: 'Brackwater Rovers', country: 'ENG', founded: 1889,
    area: 'north', playable: false, primary: '#112233', secondary: '#ffffff',
  })
  assert.equal(clubHead('x', { colours: 'red' }).primary, null)
  assert.equal(nationHead('ENG', { trophies: [{ competition: 'World Cup', season: '1966' }, 'bad'] }).trophies, 1)
  assert.equal(nationHead('ENG', { trophies: 'none' }).trophies, 0)
})

test('refsOf lists references in order with pointers and labels', () => {
  assert.deepEqual(refsOf(person), [
    { team: 'brackwater-rovers-1889', pointer: '/player/mainClub', kind: 'mainClub', label: '' },
    { team: 'brackwater-rovers-1889', pointer: '/player/career/0/club', kind: 'career', label: '1998/99' },
    { team: 'sporting-valdenza-1921', pointer: '/player/career/1/club', kind: 'career', label: '2001/02' },
    { team: 'sporting-valdenza-1921', pointer: '/coach/spells/0/team', kind: 'spell', label: '2008–2011' },
    { team: 'brackwater-rovers-1889', pointer: '/coach/spells/1/team', kind: 'spell', label: '2012' },
    { team: 'brackwater-rovers-1889', pointer: '/player/honours/0/team', kind: 'honour', label: 'League Cup 2000/01' },
    { team: 'ITA', pointer: '/player/honours/1/team', kind: 'honour', label: 'World Cup 2006' },
    { team: 'brackwater-rovers-1889', pointer: '/coach/honours/0/team', kind: 'honour', label: 'League Cup 2013/14' },
  ])
  assert.deepEqual(refsOf({ player: { career: 'x', honours: [{ team: 1 }] }, coach: { spells: [null] } }), [])
})

test('replaceTeam rewrites every reference and keeps unknown fields', () => {
  const same = replaceTeam(person, 'nowhere-fc', 'elsewhere-fc')
  assert.equal(same, person)
  const next = replaceTeam(person, 'brackwater-rovers-1889', 'new-club-1900')
  assert.equal(next === person, false)
  assert.equal(next.unknownField, 7)
  assert.deepEqual(next.extensions, { myApp: { note: 'keep me' } })
  assert.equal((next.player as Doc).mainClub, 'new-club-1900')
  const career = (next.player as Doc).career as Doc[]
  assert.equal(career[0].club, 'new-club-1900')
  assert.equal(career[1].club, 'sporting-valdenza-1921')
  const spells = (next.coach as Doc).spells as Doc[]
  assert.equal(spells[1].team, 'new-club-1900')
  assert.equal(spells[0].team, 'sporting-valdenza-1921')
  assert.equal(((next.player as Doc).honours as Doc[])[0].team, 'new-club-1900')
  assert.equal(((next.coach as Doc).honours as Doc[])[0].team, 'new-club-1900')
  assert.equal(person.player && (person.player as Doc).mainClub, 'brackwater-rovers-1889')
})
