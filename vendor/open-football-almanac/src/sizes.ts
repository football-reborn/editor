// The size report: the players an almanac holds per role, and the worlds of Football Reborn it fills with no generated
// player or club. A world has 2, 3 or 4 leagues of 20 clubs, each with or without a second division of 20 more. The report
// refuses nothing: the game generates what a small almanac lacks.
//
// The arithmetic, per club of the world, follows the game's rules: the starting pool holds 1.2 players per place of the
// squad quota of 3 goalkeepers, 8 defenders, 8 midfielders and 6 forwards (WM-12); each season a club's academy takes 2
// youngsters, on average 0.25 goalkeepers, 0.65 defenders, 0.65 midfielders and 0.45 forwards (WM-37); an academy holds
// the youngsters of 2 seasons (WM-39); a person whose clone retires comes back after 3 seasons (WM-40). Each person has at
// most one living clone, so a world keeps busy the pool, 2 seasons of intake in the academies and 3 seasons of intake
// cooling down: 40 people per club. The game draws its pool, its academies and its emergency signings only from players of
// a stature of 4 stars or more, 128 and up (WM-14); a player below enters a world only as one of his club's ex-players at
// New Career (WM-144), so the report counts him and leaves him out of what a world needs.
//
// A club with `playable` false stays in the almanac and in the first line's count, but is kept out of every world: it is
// not counted against the clubs a world needs. When the manifest names areas and at least one player's main club names
// one, the almanac's own areas are in use: the report counts in each area the clubs that are not kept out and are some
// player's main club, and a world takes the L areas with the most of them, 20 to a league or 43 with a second division: the 40 that play
// and the 3 that come in when the season's last 3 leave the world (WM-128). Without areas a world wants as many in all.
// A world with more leagues than the almanac has areas is never filled alone.
import type { AlmanacFiles } from './read.ts'

export const ROLES = ['goalkeeper', 'defender', 'midfielder', 'forward'] as const
export type Role = (typeof ROLES)[number]

const QUOTA: Record<Role, number> = { goalkeeper: 3, defender: 8, midfielder: 8, forward: 6 }
const INTAKE_PER_CLUB: Record<Role, number> = { goalkeeper: 0.25, defender: 0.65, midfielder: 0.65, forward: 0.45 }
export const POOL_SURPLUS = 1.2
export const ACADEMY_SEASONS = 2
export const COOLDOWN_SEASONS = 3
export const LEAGUE_CLUBS = 20
/** WM-128: the clubs that enter a league with a second division at the end of a season, in the place of its last 3. */
export const ENTERING_CLUBS = 3
/** WM-14: the lowest stature the game draws, 4 stars. */
export const DRAWN_STATURE = 128

/** The people of a role one club of the world keeps busy. */
export const PER_CLUB = Object.fromEntries(
  ROLES.map((role) => [role, QUOTA[role] * POOL_SURPLUS + INTAKE_PER_CLUB[role] * (ACADEMY_SEASONS + COOLDOWN_SEASONS)]),
) as Record<Role, number>

export interface AreaSize {
  id: string
  name: string
  /** The clubs of the area that are not kept out and are some player's main club. */
  clubs: number
}

export interface WorldSize {
  leagues: 2 | 3 | 4
  secondDivision: boolean
  clubs: number
  /** The players of each role the world needs. */
  need: Record<Role, number>
  fillsPlayers: boolean
  fillsClubs: boolean
  /** The clubs the world lacks: in all, or with the almanac's own areas the sum of what each area it takes lacks. */
  missingClubs: number
  /** The leagues beyond the almanac's own areas; 0 without own areas. */
  missingLeagues: number
  /** The almanac fills this world alone: enough players of every role and enough clubs. */
  fillsAlone: boolean
}

export interface SizeReport {
  players: Record<Role, number>
  /** The players of each role the game draws: a stature of DRAWN_STATURE or more. */
  drawn: Record<Role, number>
  coaches: number
  referees: number
  clubs: number
  /** The almanac's clubs that are not kept out of the game. */
  playableClubs: number
  /** The manifest's areas and the main clubs in each, when the almanac's own areas are in use. */
  areas?: AreaSize[]
  sizes: WorldSize[]
}

const SIZES = ([2, 3, 4] as const).flatMap((leagues) => [false, true].map((secondDivision) => ({ leagues, secondDivision })))

type Doc = Record<string, any>

/** The manifest's areas when a club that is some player's main club names one of them; undefined when they are not in use. */
function ownAreas(files: AlmanacFiles, mainClubs: Set<string>): { id: string; name: string }[] | undefined {
  const listed = (files.manifest as Doc | undefined)?.areas
  if (!Array.isArray(listed)) return undefined
  const ids = new Set(listed.map((area) => area?.id))
  return [...files.clubs].some(([id, club]) => mainClubs.has(id) && ids.has((club as Doc)?.area ?? null)) ? listed : undefined
}

export function sizeReport(files: AlmanacFiles): SizeReport {
  const players = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Role, number>
  const drawn = { ...players }
  let coaches = 0, referees = 0
  const mainClubs = new Set<string>()
  for (const person of files.people.values()) {
    const p = person as Record<string, any>
    if (p?.player && ROLES.includes(p.player.role)) {
      players[p.player.role as Role]++
      if (typeof p.player.stature === 'number' && p.player.stature >= DRAWN_STATURE) drawn[p.player.role as Role]++
    }
    if (typeof p?.player?.mainClub === 'string') mainClubs.add(p.player.mainClub)
    if (p?.coach) coaches++
    if (p?.referee) referees++
  }
  const clubs = files.clubs.size
  const playable = [...files.clubs].filter(([, club]) => (club as Doc)?.playable !== false)
  const areas = ownAreas(files, mainClubs)?.map(({ id, name }) => ({ id, name, clubs: playable.filter(([club, c]) => mainClubs.has(club) && (c as Doc)?.area === id).length }))
  const largest = areas?.map((area) => area.clubs).sort((a, b) => b - a)
  const sizes = SIZES.map(({ leagues, secondDivision }) => {
    const perLeague = LEAGUE_CLUBS * (secondDivision ? 2 : 1)
    const worldClubs = leagues * perLeague
    const wanted = perLeague + (secondDivision ? ENTERING_CLUBS : 0)
    const need = Object.fromEntries(ROLES.map((r) => [r, Math.ceil(PER_CLUB[r] * worldClubs - 1e-9)])) as Record<Role, number>
    const missingLeagues = largest ? Math.max(leagues - largest.length, 0) : 0
    const missingClubs = largest
      ? largest.slice(0, leagues).reduce((sum, count) => sum + Math.max(wanted - count, 0), 0)
      : Math.max(leagues * wanted - playable.length, 0)
    const fillsPlayers = ROLES.every((r) => drawn[r] >= need[r])
    const fillsClubs = missingLeagues === 0 && missingClubs === 0
    return { leagues, secondDivision, clubs: worldClubs, need, fillsPlayers, fillsClubs, missingClubs, missingLeagues, fillsAlone: fillsPlayers && fillsClubs }
  })
  return { players, drawn, coaches, referees, clubs, playableClubs: playable.length, ...(areas ? { areas } : {}), sizes }
}

/** The report as lines of text, for the command line. */
export function sizeLines(report: SizeReport): string[] {
  const { players: p, drawn: d } = report
  const drawnTotal = ROLES.reduce((sum, r) => sum + d[r], 0)
  const n = (count: number, word: string) => `${count} ${count === 1 ? word : word === 'coach' ? 'coaches' : `${word}s`}`
  const keptOut = report.clubs - report.playableClubs
  const lines = [
    `The almanac holds ${n(p.goalkeeper, 'goalkeeper')}, ${n(p.defender, 'defender')}, ${n(p.midfielder, 'midfielder')}, ${n(p.forward, 'forward')}, ${n(report.coaches, 'coach')}, ${n(report.referees, 'referee')} and ${n(report.clubs, 'club')}${keptOut > 0 ? `, ${keptOut} of them kept out of the game` : ''}.`,
    `${drawnTotal} of its players have a stature of 4 stars or more (${DRAWN_STATURE}), the ones the game draws: ${n(d.goalkeeper, 'goalkeeper')}, ${n(d.defender, 'defender')}, ${n(d.midfielder, 'midfielder')}, ${n(d.forward, 'forward')}.`,
  ]
  if (report.areas) {
    lines.push(`Its players' main clubs by area: ${report.areas.map((area) => `${area.name} ${area.clubs}`).join(', ')}.`)
  }
  lines.push('World size                         clubs   GK    DF    MF    FW   filled alone')
  for (const s of report.sizes) {
    const name = `${s.leagues} leagues${s.secondDivision ? ' with second divisions' : ''}`
    const lacks = [
      ...ROLES.filter((r) => d[r] < s.need[r]).map((r) => n(s.need[r] - d[r], r)),
      ...(s.fillsClubs ? [] : [n(s.missingClubs, 'club')]),
    ]
    const cells = [s.clubs, ...ROLES.map((r) => s.need[r])].map((c) => String(c).padStart(5))
    const status = s.fillsAlone
      ? 'yes'
      : s.missingLeagues > 0 && report.areas
        ? `no: the almanac has ${n(report.areas.length, 'area')}`
        : `no: the game generates ${lacks.join(', ')}`
    lines.push(`${name.padEnd(34)} ${cells.join(' ')}   ${status}`)
  }
  return lines
}
