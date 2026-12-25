// A small invented almanac for tests: three clubs, four people, one nation with a trophy and an extra README.
import type { AlmanacContent, Doc } from '../src/core/types.ts'

const RATINGS: Record<string, string[]> = {
  technical: [
    'ballControl', 'dribbling', 'finishing', 'longShots', 'shortPassing',
    'longPassing', 'crossing', 'heading', 'tackling', 'sliding',
  ],
  physical: [
    'pace', 'acceleration', 'agility', 'balance', 'strength',
    'stamina', 'elevation', 'reactions', 'flexibility', 'robustness',
  ],
  mental: [
    'composure', 'workRate', 'leadership', 'flair', 'determination',
    'aggression', 'bravery', 'stability', 'concentration', 'thinkingSpeed',
  ],
  tactical: [
    'positioning', 'marking', 'offTheBall', 'anticipation', 'vision',
    'decisions', 'communication', 'gameReading', 'tacticalDiscipline', 'gameManagement',
  ],
  goalkeeping: [
    'reflexes', 'shotStopping', 'handling', 'parrying', 'aerialCommand',
    'oneOnOnes', 'gkPositioning', 'distribution', 'sweeping', 'penaltySaving',
  ],
  intangibles: [
    'naturalFitness', 'professionalism', 'versatility', 'adaptability', 'injuryResistance',
    'sportsmanship', 'roleLearning', 'consistency', 'ambition', 'bigGameTemperament',
  ],
}

function attributes(value: number): Doc {
  const out: Doc = {}
  for (const [category, keys] of Object.entries(RATINGS)) {
    const ratings: Doc = {}
    for (const key of keys) ratings[key] = value
    out[category] = ratings
  }
  return out
}

const README = new TextEncoder().encode('# Made Up Almanac\n\nA small fixture for tests.\n')

export function fixtureContent(): AlmanacContent {
  const manifest: Doc = {
    formatVersion: '1.2',
    kind: 'almanac',
    name: 'Made Up Almanac',
    description: 'A small invented almanac for tests.',
    year: 2024,
    license: 'CC0-1.0',
    authors: ['Test Author'],
    language: 'en',
    areas: [
      { id: 'north', name: 'Northern League' },
      { id: 'south', name: 'Southern League' },
    ],
    buildExtensions: { 'test-app': ['kept'] },
    extensions: {
      'test-app': { kept: 'manifest-kept', unknownField: { nested: true } },
      'other-app': { note: 'left out of the build' },
    },
  }

  const clubs = new Map<string, Doc>([
    ['ashford-vale-1901', {
      name: 'Ashford Vale',
      shortName: 'ASH',
      country: 'ENG',
      area: 'north',
      founded: '1901',
      colours: { primary: '#112233', secondary: '#ffffff' },
      trophies: [{ competition: 'Made Up League', season: '2019' }],
      extensions: { 'test-app': { kept: 'club-kept' } },
    }],
    ['brimwick-town-1920', {
      name: 'Brimwick Town',
      country: 'ENG',
      area: 'south',
      founded: '1920',
      extensions: { 'other-app': { only: true } },
    }],
    ['cinderport-rovers-1888', {
      name: 'Cinderport Rovers',
      country: 'ENG',
      founded: '1888',
    }],
  ])

  const people = new Map<string, Doc>([
    ['arlo-fenn-1990', {
      name: { known: 'Arlo Fenn' },
      born: '1990-03-14',
      nationality: 'ENG',
      player: {
        role: 'forward',
        mainPosition: 'CFW',
        foot: 'right',
        stature: 180,
        primeYear: 2014,
        mainClub: 'ashford-vale-1901',
        attributes: attributes(120),
        career: [{ season: '2012/13', club: 'ashford-vale-1901', apps: 20, goals: 5 }],
        honours: [
          { team: 'ENG', competition: 'Made Up Cup', season: '2020' },
          { team: 'ashford-vale-1901', competition: 'Made Up League', season: '2019' },
        ],
      },
      extensions: {
        'test-app': { kept: 'arlo-kept', unknownField: { nested: 7 } },
        'other-app': { note: 'left out of the build' },
      },
    }],
    ['bettina-quill-1985', {
      name: { known: 'Bettina Quill' },
      born: '1985-07-02',
      nationality: 'ENG',
      player: {
        role: 'defender',
        mainPosition: 'CDF',
        foot: 'left',
        stature: 150,
        primeYear: 2009,
        mainClub: 'brimwick-town-1920',
        attributes: attributes(110),
      },
      coach: {
        stature: 140,
        formation: '4-4-2',
        characteristics: { mentality: 3, tempo: 3 },
      },
      extensions: { 'test-app': { kept: 'bettina-kept' } },
    }],
    ['cormac-hale-1960', {
      name: { known: 'Cormac Hale' },
      born: '1960-01-10',
      nationality: 'ENG',
      coach: {
        stature: 160,
        formation: '3-5-2',
        spells: [{ team: 'ashford-vale-1901', from: 2000, to: 2005 }],
      },
      extensions: { 'other-app': { only: true } },
    }],
    ['daria-lowe-1975', {
      name: { known: 'Daria Lowe' },
      born: '1975-11-23',
      nationality: 'ENG',
      referee: {},
      extensions: { 'test-app': { kept: 'daria-kept', unknownField: true } },
    }],
  ])

  const nations = new Map<string, Doc>([
    ['ENG', {
      trophies: [{ competition: 'Made Up Cup', season: '2020' }],
      extensions: { 'test-app': { kept: 'nation-kept', unknownField: ['x'] } },
    }],
  ])

  const extras = new Map<string, Uint8Array>([['README.md', README]])
  return { manifest, people, clubs, nations, extras }
}
