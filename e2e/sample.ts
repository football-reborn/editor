// An invented almanac for the screenshots: 24 clubs with colours, crests and kits, 60 players with varied ratings, careers and
// honours, and 3 coaches. One club holds one refused colour value so the Check screen has a problem to list.
import { clubId, personId } from '../src/core/ids.ts'
import type { AlmanacContent, Doc } from '../src/core/types.ts'

export const RATINGS: Record<string, string[]> = {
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

export const GIVEN = [
  'Arden', 'Bramwell', 'Corin', 'Dell', 'Elric', 'Fenn', 'Galen', 'Hollis', 'Ivor', 'Jory',
  'Kell', 'Larkin', 'Marlow', 'Nevin', 'Orrin', 'Perrin', 'Quillan', 'Rook', 'Sable', 'Tarn',
]
export const FAMILY = [
  'Ashfen', 'Barrowmere', 'Cranemoor', 'Dunwick', 'Elmsworth', 'Fallowby', 'Garrowfen', 'Hawthorn', 'Ilsley', 'Jarrow',
  'Kestrelby', 'Larkspur', 'Mossvale', 'Northcott', 'Oakhurst', 'Pellow', 'Quarrystone', 'Rushmere', 'Stonebrook', 'Thornbury',
]
const CLUB_NAMES = [
  'Aldermere Athletic', 'Bramblewick Town', 'Cinderfell United', 'Dunmoor Rovers', 'Elderby City', 'Fallowmere FC',
  'Glasswater Albion', 'Harrowfen Wanderers', 'Ironbrook Athletic', 'Juniper Vale', 'Kestrelmoor Town', 'Larkspur United',
  'Misthaven Rovers', 'Northwick Albion', 'Oakenshade City', 'Pinecrest Athletic', 'Quarrystone Town', 'Redmarsh United',
  'Silverdell Rovers', 'Thornvale Albion', 'Umberfield City', 'Violetmoor Athletic', 'Westmere Town', 'Yarrowfen United',
]
export const COLOURS: [string, string][] = [
  ['#8f1d2c', '#f2e8d8'], ['#1f4d8f', '#ecc42a'], ['#2e6b3a', '#f2e8d8'], ['#5a2a7a', '#ecc42a'],
  ['#b3541e', '#1d1712'], ['#1d5c6b', '#f2e8d8'], ['#8f6b1d', '#1d1712'], ['#6b1d4d', '#f2e8d8'],
  ['#2b3d7a', '#ecc42a'], ['#4a5d23', '#f2e8d8'], ['#7a2b2b', '#f2e8d8'], ['#2b7a6b', '#1d1712'],
]
export const COUNTRIES = ['ENG', 'FRA', 'ITA', 'ESP', 'GER', 'NED', 'POR', 'BEL']
export const PARTITIONS = [
  'plain', 'per-pale', 'per-fess', 'per-bend', 'per-bend-sinister',
  'per-saltire', 'per-chevron', 'quarterly', 'chief', 'bordure',
]
export const CHARGES = [
  'aquila', 'leo', 'stella', 'corona', 'arbor', 'navis', 'turris', 'draco', 'luna', 'sol', 'fulmen', 'rota',
]
export const PATTERNS = ['plain', 'stripes', 'hoops', 'halves']
export const POSITIONS: Record<string, string[]> = {
  goalkeeper: ['GK'],
  defender: ['CDF', 'LDF', 'RDF'],
  midfielder: ['CMF', 'CDM', 'LMF', 'RMF', 'CAM'],
  forward: ['CFW', 'LFW', 'RFW'],
}

export const clamp = (value: number): number => Math.max(0, Math.min(255, value))

function nameOf(index: number): string {
  const given = GIVEN[index % GIVEN.length]!
  const family = FAMILY[(index * 7 + Math.floor(index / GIVEN.length) * 3) % FAMILY.length]!
  return `${given} ${family}`
}

export const SAMPLE_BAD_CLUB_ID = clubId(CLUB_NAMES[0]!, 1880, () => false)
export const SAMPLE_CLUB_ID = clubId(CLUB_NAMES[1]!, 1885, () => false)
export const SAMPLE_PLAYER_ID = personId(nameOf(0), 1975, () => false)

export function sampleContent(): AlmanacContent {
  const clubs = new Map<string, Doc>()
  const clubIds: string[] = []
  const clubTrophies = new Map<string, Doc[]>()
  for (let i = 0; i < CLUB_NAMES.length; i++) {
    const name = CLUB_NAMES[i]!
    const founded = 1880 + i * 5
    const id = clubId(name, founded, (candidate) => clubs.has(candidate))
    clubIds.push(id)
    const [primary, secondary] = COLOURS[i % COLOURS.length]!
    const bad = i === 0
    const kitPrimary = bad ? secondary : primary
    const pattern = PATTERNS[i % PATTERNS.length]!
    const home: Doc = { shirt: kitPrimary, shorts: secondary, socks: kitPrimary, trim: secondary }
    if (pattern !== 'plain') {
      home.pattern = pattern
      home.patternColour = secondary
    }
    const era: Doc = { from: 2005, to: 2024, home }
    if (i % 3 === 0) era.away = { shirt: secondary, shorts: kitPrimary, socks: secondary }
    const trophies: Doc[] = [{ competition: 'Invitational League', season: String(2010 + (i % 15)) }]
    if (i % 4 === 0) trophies.push({ competition: 'Founders Cup', season: String(2012 + (i % 12)) })
    clubTrophies.set(id, trophies)
    clubs.set(id, {
      name,
      country: COUNTRIES[i % COUNTRIES.length]!,
      founded: String(founded),
      colours: { primary: bad ? '#12345' : primary, secondary },
      crest: { partition: PARTITIONS[i % PARTITIONS.length]!, charge: CHARGES[i % CHARGES.length]! },
      kits: [era],
      trophies,
    })
  }

  const people = new Map<string, Doc>()
  const categories = Object.entries(RATINGS)
  for (let i = 0; i < 60; i++) {
    const name = nameOf(i)
    const birthYear = 1975 + (i % 25)
    const born = `${birthYear}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`
    const id = personId(name, birthYear, (candidate) => people.has(candidate))
    const role = i % 10 === 0 ? 'goalkeeper' : i % 3 === 0 ? 'defender' : i % 3 === 1 ? 'midfielder' : 'forward'
    const positions = POSITIONS[role]!
    const mainPosition = positions[i % positions.length]!
    const mainClub = clubIds[i % clubIds.length]!
    const base = 70 + ((i * 29) % 150)
    const attributes: Doc = {}
    for (let c = 0; c < categories.length; c++) {
      const [category, keys] = categories[c]!
      const row: Doc = {}
      for (let a = 0; a < keys.length; a++) {
        let value = base + ((c * 13 + a * 7 + i * 5) % 60) - 30
        if (category === 'goalkeeping') value = role === 'goalkeeper' ? value + 35 : 5 + ((i + a) % 25)
        row[keys[a]!] = clamp(value)
      }
      attributes[category] = row
    }
    const career: Doc[] = []
    const careerRows = 1 + (i % 3)
    for (let j = 0; j < careerRows; j++) {
      const start = 2014 + ((i + j) % 9)
      const row: Doc = {
        season: `${start}/${String((start + 1) % 100).padStart(2, '0')}`,
        club: j === 0 ? mainClub : clubIds[(i + j) % clubIds.length]!,
        apps: 10 + ((i * 3 + j * 7) % 30),
      }
      if (role === 'goalkeeper') row.conceded = 10 + ((i * 5 + j * 9) % 40)
      else row.goals = (i * 5 + j * 11) % 20
      career.push(row)
    }
    const honours: Doc[] = []
    const honourRows = 1 + (i % 2)
    for (let j = 0; j < honourRows; j++) {
      const team = j === 0 ? mainClub : clubIds[(i + j) % clubIds.length]!
      const trophy = clubTrophies.get(team)![0]!
      honours.push({ team, competition: trophy.competition, season: trophy.season })
    }
    people.set(id, {
      name: { known: name },
      born,
      nationality: COUNTRIES[i % COUNTRIES.length]!,
      player: {
        role,
        mainPosition,
        foot: i % 3 === 0 ? 'left' : i % 5 === 0 ? 'both' : 'right',
        stature: clamp(80 + ((i * 23) % 160)),
        primeYear: Math.max(birthYear + 14, Math.min(2024, birthYear + 27)),
        mainClub,
        attributes,
        playingStyle: i % 2 === 0 ? 'Direct and quick between the lines.' : 'Patient in build-up and strong in the air.',
        careerSummary: 'A steady rise through the divisions of the sample league.',
        career,
        honours,
      },
    })
  }

  for (let c = 0; c < 3; c++) {
    const name = nameOf(60 + c)
    const birthYear = 1962 + c * 5
    const id = personId(name, birthYear, (candidate) => people.has(candidate))
    const team = clubIds[(c * 5 + 1) % clubIds.length]!
    const trophy = clubTrophies.get(team)![0]!
    people.set(id, {
      name: { known: name },
      born: `${birthYear}-0${c + 1}-15`,
      nationality: COUNTRIES[(c + 3) % COUNTRIES.length]!,
      coach: {
        stature: 120 + c * 30,
        formation: ['4-4-2', '4-3-3', '3-5-2'][c]!,
        spells: [{ team, from: 2005 + c, to: 2012 + c }],
        honours: [{ team, competition: trophy.competition, season: trophy.season }],
      },
    })
  }

  const manifest: Doc = {
    formatVersion: '1.2',
    kind: 'almanac',
    name: 'Sample Almanac',
    description: 'An invented almanac for the editor screenshots.',
    year: 2024,
    license: 'CC0-1.0',
    authors: ['Sample Author'],
    language: 'en',
  }
  const extras = new Map<string, Uint8Array>([
    ['README.md', new TextEncoder().encode('# Sample Almanac\n\nAn invented almanac for the editor screenshots.\n')],
  ])
  return { manifest, people, clubs, nations: new Map(), extras }
}
