// Pure edits of a person's document: optional fields leave their key when emptied, empty lists and objects leave too, and a
// profile switch adds its smallest valid block or removes it.
import type { Doc } from '../core/types.ts'
import { docs, getAt, isDoc, setAt, text, type Path } from '../core/values.ts'
import { DEFAULT_POSITION, positionAllowed, ROLE_POSITION, smallestProfile, type ProfileKind } from './new-person.ts'
import {
  APPEARANCE_KEYS, ATTRIBUTES, ATTRIBUTE_CATEGORIES, AWARD_KEYS, CAREER_ROW_KEYS, CHARACTERISTIC_KEYS, COACH_KEYS,
  FORMATIONS, HONOUR_KEYS, NAME_KEYS, NATIONAL_ROW_KEYS, OTHER_POSITION_KEYS, PERSON_KEYS, PLAYER_KEYS, ROLES,
  SOURCE_KEYS, SPELL_KEYS,
} from './schema-values.ts'

/** Sets an optional value, removing its key when the value is empty, an empty list or an empty object. */
export function setOptional(doc: Doc, path: Path, value: unknown): Doc {
  if (value === undefined || value === '') return setAt(doc, path, undefined)
  if (Array.isArray(value) && value.length === 0) return setAt(doc, path, undefined)
  if (isDoc(value) && Object.keys(value).length === 0) return setAt(doc, path, undefined)
  return setAt(doc, path, value)
}

/** The appearance object, or null when it is not one. */
export const appearanceOf = (doc: Doc): Doc | null => (isDoc(doc.appearance) ? doc.appearance : null)

/** Sets one appearance field; an empty object leaves. A beard style of none drops the beard colour. */
export function setAppearanceField(doc: Doc, key: string, value: unknown): Doc {
  const current = appearanceOf(doc)
  const next: Doc = current ? { ...current } : {}
  if (value === undefined || value === '') delete next[key]
  else next[key] = value
  if (key === 'beardStyle' && value === 'none') delete next.beardColour
  if (Object.keys(next).length === 0) return setAt(doc, ['appearance'], undefined)
  return setAt(doc, ['appearance'], next)
}

/** The other nationalities of a person, as a list of codes. */
export function otherNationalitiesOf(doc: Doc): string[] {
  return Array.isArray(doc.otherNationalities)
    ? doc.otherNationalities.filter((code): code is string => typeof code === 'string')
    : []
}

/** Adds a further nationality when it is not empty, not the nationality and not already there. */
export function addOtherNationality(doc: Doc, code: string): Doc {
  const c = code.trim()
  const list = otherNationalitiesOf(doc)
  if (c === '' || c === text(doc.nationality) || list.includes(c) || list.length >= 10) return doc
  return setAt(doc, ['otherNationalities'], [...list, c])
}

/** Removes a further nationality by its place; an empty list leaves. */
export function removeOtherNationality(doc: Doc, index: number): Doc {
  const list = otherNationalitiesOf(doc)
  if (index < 0 || index >= list.length) return doc
  const next = list.filter((_, i) => i !== index)
  return next.length === 0 ? setAt(doc, ['otherNationalities'], undefined) : setAt(doc, ['otherNationalities'], next)
}

/** Turns a profile on with its smallest valid block, or removes it. */
export function setProfile(doc: Doc, kind: ProfileKind, on: boolean, input: { born: string; almanacYear: number; mainClub: string }): Doc {
  if (on) return setAt(doc, [kind], smallestProfile(kind, input))
  return setAt(doc, [kind], undefined)
}

/** The profile blocks a person holds. */
export function profilesOf(doc: Doc): ProfileKind[] {
  const out: ProfileKind[] = []
  if (isDoc(doc.player)) out.push('player')
  if (isDoc(doc.coach)) out.push('coach')
  if (isDoc(doc.referee)) out.push('referee')
  return out
}

/** The first club id of a list of clubs, or '' when there is none. */
export function firstClubId(clubs: readonly { id: string }[]): string {
  return clubs[0]?.id ?? ''
}

/** Reads a person's age-relevant birth year from its born value. */
export function bornOf(doc: Doc): string {
  return text(doc.born) ?? ''
}

/** The main club of a player block, or '' when there is none. */
export function mainClubOf(doc: Doc): string {
  const player = isDoc(doc.player) ? doc.player : null
  return text(player?.mainClub) ?? ''
}

/** The list of rows under a path, filtered to objects. */
export function rowsAt(doc: Doc, path: Path): Doc[] {
  return docs(getAt(doc, path))
}

/** The integer at a path, or undefined. */
export function intAt(doc: Doc, path: Path): number | undefined {
  const value = getAt(doc, path)
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined
}

/** Changes a player's role and adjusts the main position in the same change: GK for a goalkeeper, the role's central slot to or
 * from one. A main position that is no longer allowed takes the new role's central slot; other positions drop the new main. */
export function changePlayerRole(player: Doc, role: string): Doc {
  const nextRole = ROLES.includes(role) ? role : text(player.role) ?? ''
  const oldRole = text(player.role) ?? ''
  const current = text(player.mainPosition) ?? ''
  const next: Doc = { ...player, role: nextRole }
  if (nextRole === 'goalkeeper') next.mainPosition = 'GK'
  else if (oldRole === 'goalkeeper' || !positionAllowed(nextRole, current)) next.mainPosition = ROLE_POSITION[nextRole] ?? DEFAULT_POSITION
  const main = text(next.mainPosition) ?? ''
  if (Array.isArray(next.otherPositions)) {
    const kept = next.otherPositions.filter((row) => !(isDoc(row) && text(row.position) === main))
    if (kept.length !== next.otherPositions.length) {
      if (kept.length === 0) delete next.otherPositions
      else next.otherPositions = kept
    }
  }
  return next
}

/** The player's other positions as position and level, ignoring rows that are not one. */
export function otherPositionsOf(player: Doc): { position: string; level: number }[] {
  const out: { position: string; level: number }[] = []
  for (const row of docs(player.otherPositions)) {
    const position = text(row.position)
    const level = typeof row.level === 'number' && Number.isInteger(row.level) ? row.level : null
    if (position !== null && position !== '' && level !== null && level >= 1 && level <= 4) out.push({ position, level })
  }
  return out
}

/** The other positions that hold a level and the rest still to add, in the order of `available`. */
export function otherPositionChoices(available: readonly string[], others: readonly { position: string; level: number }[]): {
  withLevel: string[]
  rest: string[]
} {
  const levels = new Set(others.filter((row) => row.level >= 1 && row.level <= 4).map((row) => row.position))
  return {
    withLevel: available.filter((position) => levels.has(position)),
    rest: available.filter((position) => !levels.has(position)),
  }
}

/** Sets the level of another position in its own row, a new one at the end; 0 removes the row, and an empty list leaves its key. */
export function setOtherPosition(player: Doc, position: string, level: number): Doc {
  if (position === (text(player.mainPosition) ?? '')) return player
  const rows: unknown[] = Array.isArray(player.otherPositions) ? player.otherPositions : []
  const at = rows.findIndex((row) => isDoc(row) && text(row.position) === position)
  const list = rows.slice()
  if (level < 1 || level > 4) {
    if (at < 0) return player
    list.splice(at, 1)
  } else if (at < 0) list.push({ position, level })
  else list[at] = { ...(rows[at] as Doc), level }
  if (list.length > 0) return { ...player, otherPositions: list }
  const next = { ...player }
  delete next.otherPositions
  return next
}

/** Sets one sub-attribute of a player. */
export function setAttribute(player: Doc, category: string, attribute: string, value: number): Doc {
  const attributes = isDoc(player.attributes) ? player.attributes : {}
  const row = isDoc(attributes[category]) ? { ...(attributes[category] as Doc) } : {}
  row[attribute] = value
  return { ...player, attributes: { ...attributes, [category]: row } }
}

/** Sets all ten sub-attributes of a category to one value. */
export function setAllAttributes(player: Doc, category: string, value: number): Doc {
  const attributes = isDoc(player.attributes) ? player.attributes : {}
  const row = isDoc(attributes[category]) ? { ...(attributes[category] as Doc) } : {}
  for (const key of ATTRIBUTES[category] ?? []) row[key] = value
  return { ...player, attributes: { ...attributes, [category]: row } }
}

/** The category's own rating, or undefined when it is automatic. */
export function categoryRatingOf(player: Doc, category: string): number | undefined {
  const categories = isDoc(player.categories) ? player.categories : null
  const value = categories?.[category]
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined
}

/** Sets a category's own rating; undefined makes it automatic, and an empty categories object leaves its key. */
export function setCategoryRating(player: Doc, category: string, value: number | undefined): Doc {
  const categories = isDoc(player.categories) ? { ...player.categories } : {}
  if (value === undefined) delete categories[category]
  else categories[category] = value
  if (Object.keys(categories).length === 0) {
    if (!Object.hasOwn(player, 'categories')) return player
    const next = { ...player }
    delete next.categories
    return next
  }
  return { ...player, categories }
}

/** The mean of ten sub-attributes, rounded to an integer rating. */
export function meanRating(values: readonly number[]): number {
  if (values.length === 0) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

/** The mean rating of a category's ten sub-attributes, missing values read as 0. */
export function categoryMeanRating(player: Doc, category: string): number {
  const attributes = isDoc(player.attributes) ? player.attributes : null
  const row = attributes && isDoc(attributes[category]) ? attributes[category] as Doc : null
  const values = (ATTRIBUTES[category] ?? []).map((key) => {
    const value = row?.[key]
    return typeof value === 'number' && Number.isInteger(value) ? value : 0
  })
  return meanRating(values)
}

/** The season after a season written as 1998 or 1998/99, or '' when it is not one. */
export function nextSeason(season: string): string {
  const m = /^(\d{4})(?:\/(\d{2}))?$/.exec(season.trim())
  if (!m) return ''
  const year = Number(m[1])
  if (m[2] === undefined) return String(year + 1)
  const next = year + 1
  return `${next}/${String((next + 1) % 100).padStart(2, '0')}`
}

/** A new career row after the last: the season after its own and the same club or free name. */
export function nextCareerRow(rows: readonly Doc[], fallbackClub: string, fallbackSeason = ''): Doc {
  const last = rows.length > 0 ? rows[rows.length - 1]! : null
  const row: Doc = { season: last ? nextSeason(text(last.season) ?? '') : fallbackSeason }
  if (last) {
    const club = text(last.club)
    const clubName = text(last.clubName)
    if (club !== null && club !== '') row.club = club
    else if (clubName !== null && clubName !== '') row.clubName = clubName
    else if (fallbackClub !== '') row.club = fallbackClub
  } else if (fallbackClub !== '') row.club = fallbackClub
  return row
}

/** One trophy of a team's file. */
export interface Trophy { competition: string; season: string }

/** The trophies a team's file lists, ignoring malformed rows. */
export function trophiesOfTeam(doc: Doc | null): Trophy[] {
  if (!doc) return []
  const out: Trophy[] = []
  for (const row of docs(doc.trophies)) {
    const competition = text(row.competition)
    const season = text(row.season)
    if (competition !== null && competition !== '' && season !== null && season !== '') out.push({ competition, season })
  }
  return out
}

/** The key of a trophy for matching a person's honour against its team's list. */
export const trophyId = (trophy: Trophy): string => `${trophy.competition}\u0000${trophy.season}`

/** Whether a team's file lists a competition and season. */
export function hasTrophy(doc: Doc | null, competition: string, season: string): boolean {
  return trophiesOfTeam(doc).some((trophy) => trophy.competition === competition && trophy.season === season)
}

/** Adds a trophy to a team's file; a new team's file is created, and a trophy already listed leaves the document as it was. */
export function addTrophyToTeam(doc: Doc | null, competition: string, season: string): Doc | null {
  const c = competition.trim()
  const s = season.trim()
  if (c === '' || s === '') return doc
  if (hasTrophy(doc, c, s)) return doc
  const list = Array.isArray(doc?.trophies) ? doc.trophies.slice() : []
  list.push({ competition: c, season: s })
  return { ...(doc ?? {}), trophies: list }
}

/** The folder a team's file lives in: nations for a country code, clubs otherwise. */
export const teamFolderOf = (team: string): 'clubs' | 'nations' => (/^[A-Z]{3}$/.test(team) ? 'nations' : 'clubs')

/** The other formations of a coach block, as strings. */
export function otherFormationsOf(coach: Doc): string[] {
  return Array.isArray(coach.otherFormations)
    ? coach.otherFormations.filter((formation): formation is string => typeof formation === 'string')
    : []
}

/** Adds another formation when it is allowed, not the preferred one and not already there. */
export function addOtherFormation(coach: Doc, formation: string): Doc {
  const list = otherFormationsOf(coach)
  if (!FORMATIONS.includes(formation) || formation === text(coach.formation) || list.includes(formation) || list.length >= 25) return coach
  return { ...coach, otherFormations: [...list, formation] }
}

/** Removes another formation by its place; an empty list leaves its key. */
export function removeOtherFormation(coach: Doc, index: number): Doc {
  const list = otherFormationsOf(coach)
  if (index < 0 || index >= list.length) return coach
  const next = list.filter((_, i) => i !== index)
  if (next.length === 0) {
    const copy = { ...coach }
    delete copy.otherFormations
    return copy
  }
  return { ...coach, otherFormations: next }
}

function pickUnknown(obj: Doc, known: readonly string[]): Doc {
  const out: Doc = {}
  for (const key of Object.keys(obj)) if (!known.includes(key)) out[key] = obj[key]
  return out
}

function setIfAny(target: Doc, key: string, value: Doc): void {
  if (Object.keys(value).length > 0) target[key] = value
}

function unknownRows(list: unknown, known: readonly string[]): Doc {
  const out: Doc = {}
  if (!Array.isArray(list)) return out
  list.forEach((row, index) => {
    if (!isDoc(row)) return
    const unknown = pickUnknown(row, known)
    if (Object.keys(unknown).length > 0) out[String(index)] = unknown
  })
  return out
}

/** The fields the editor does not know, and whatever `extensions` holds, for the read-only block of the Sources section. */
export function unknownFieldsOf(doc: Doc): Doc {
  const result: Doc = {}
  for (const key of Object.keys(doc)) {
    if (key === 'extensions' || PERSON_KEYS.includes(key)) continue
    result[key] = doc[key]
  }
  if (Object.hasOwn(doc, 'extensions')) result.extensions = doc.extensions
  const name = isDoc(doc.name) ? doc.name : null
  if (name) setIfAny(result, 'name', pickUnknown(name, NAME_KEYS))
  const appearance = isDoc(doc.appearance) ? doc.appearance : null
  if (appearance) setIfAny(result, 'appearance', pickUnknown(appearance, APPEARANCE_KEYS))
  const referee = isDoc(doc.referee) ? doc.referee : null
  if (referee) setIfAny(result, 'referee', referee)
  const player = isDoc(doc.player) ? doc.player : null
  if (player) {
    const unknown = pickUnknown(player, PLAYER_KEYS)
    setIfAny(unknown, 'otherPositions', unknownRows(player.otherPositions, OTHER_POSITION_KEYS))
    setIfAny(unknown, 'career', unknownRows(player.career, CAREER_ROW_KEYS))
    setIfAny(unknown, 'nationalTeam', unknownRows(player.nationalTeam, NATIONAL_ROW_KEYS))
    setIfAny(unknown, 'honours', unknownRows(player.honours, HONOUR_KEYS))
    setIfAny(unknown, 'awards', unknownRows(player.awards, AWARD_KEYS))
    if (isDoc(player.categories)) setIfAny(unknown, 'categories', pickUnknown(player.categories, ATTRIBUTE_CATEGORIES))
    if (isDoc(player.attributes)) {
      const attributes = player.attributes
      const nested = pickUnknown(attributes, ATTRIBUTE_CATEGORIES)
      for (const category of ATTRIBUTE_CATEGORIES) {
        const row = attributes[category]
        if (isDoc(row)) setIfAny(nested, category, pickUnknown(row, ATTRIBUTES[category] ?? []))
      }
      setIfAny(unknown, 'attributes', nested)
    }
    setIfAny(result, 'player', unknown)
  }
  const coach = isDoc(doc.coach) ? doc.coach : null
  if (coach) {
    const unknown = pickUnknown(coach, COACH_KEYS)
    if (isDoc(coach.characteristics)) setIfAny(unknown, 'characteristics', pickUnknown(coach.characteristics, CHARACTERISTIC_KEYS))
    setIfAny(unknown, 'spells', unknownRows(coach.spells, SPELL_KEYS))
    setIfAny(unknown, 'honours', unknownRows(coach.honours, HONOUR_KEYS))
    setIfAny(result, 'coach', unknown)
  }
  setIfAny(result, 'sources', unknownRows(doc.sources, SOURCE_KEYS))
  return result
}
