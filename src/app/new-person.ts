// The new person's document and the smallest profile blocks, built from the format's schema lists and default ratings.
import { validId } from '../core/format.ts'
import { personId } from '../core/ids.ts'
import type { Doc } from '../core/types.ts'
import { ATTRIBUTES, ATTRIBUTE_CATEGORIES, MAIN_POSITIONS, OUTFIELD_POSITIONS, ROLES } from './schema-values.ts'

export const DEFAULT_STATURE = 128
export const DEFAULT_ATTRIBUTE = 100
export const OUTFIELD_GOALKEEPING = 7
export const DEFAULT_FOOT = 'right'
export const DEFAULT_ROLE = 'forward'
export const DEFAULT_POSITION = 'CFW'

export const ROLE_POSITION: Readonly<Record<string, string>> = {
  goalkeeper: 'GK', defender: 'CDF', midfielder: 'CMF', forward: 'CFW',
}

const ISO_DATE = /^[0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$/

export type BornProblem = 'required' | 'format' | null
export type IdProblem = 'required' | 'rule' | 'year' | 'taken' | null
export type ProfileKind = 'player' | 'coach' | 'referee'

/** What is wrong with a birth year or date, or null when it is one. */
export function bornProblem(born: string): BornProblem {
  const s = born.trim()
  if (s === '') return 'required'
  if (!ISO_DATE.test(s)) return 'format'
  if (s.length === 10) {
    const [y, m, d] = s.split('-').map(Number)
    const days = new Date(Date.UTC(y!, m!, 0)).getUTCDate()
    if (d! > days) return 'format'
  }
  return null
}

/** The birth year of a year or date, or null when it is not one. */
export function bornYear(born: string): number | null {
  const s = born.trim()
  return bornProblem(s) === null ? Number(s.slice(0, 4)) : null
}

/** The year of a player's peak: 27 years after birth, capped by the almanac's year, at least 14 years after birth. */
export function primeYearFor(birthYear: number, almanacYear: number): number {
  return Math.max(birthYear + 14, Math.min(almanacYear, birthYear + 27))
}

/** The 60 sub-attributes at the new player's defaults: 100 each, goalkeeping 7 for an outfield player. */
export function defaultAttributes(role: string): Doc {
  const keeper = role === 'goalkeeper'
  const out: Doc = {}
  for (const category of ATTRIBUTE_CATEGORIES) {
    const row: Doc = {}
    const value = category === 'goalkeeping' && !keeper ? OUTFIELD_GOALKEEPING : DEFAULT_ATTRIBUTE
    for (const key of ATTRIBUTES[category] ?? []) row[key] = value
    out[category] = row
  }
  return out
}

/** The smallest valid player block. */
export function defaultPlayerBlock(input: {
  born: string
  almanacYear: number
  mainClub: string
  role?: string
  mainPosition?: string
}): Doc {
  const role = input.role !== undefined && ROLES.includes(input.role) ? input.role : DEFAULT_ROLE
  const position = role === 'goalkeeper'
    ? 'GK'
    : input.mainPosition !== undefined && OUTFIELD_POSITIONS.includes(input.mainPosition)
      ? input.mainPosition
      : ROLE_POSITION[role] ?? OUTFIELD_POSITIONS[0] ?? DEFAULT_POSITION
  const year = bornYear(input.born)
  return {
    role,
    mainPosition: position,
    foot: DEFAULT_FOOT,
    stature: DEFAULT_STATURE,
    primeYear: primeYearFor(year ?? 0, input.almanacYear),
    mainClub: input.mainClub,
    attributes: defaultAttributes(role),
  }
}

/** The smallest valid coach block. */
export const defaultCoachBlock = (): Doc => ({ stature: DEFAULT_STATURE })

/** The smallest valid block of a profile kind. */
export function smallestProfile(kind: ProfileKind, input: { born: string; almanacYear: number; mainClub: string }): Doc {
  if (kind === 'player') return defaultPlayerBlock(input)
  if (kind === 'coach') return defaultCoachBlock()
  return {}
}

export interface NewPersonInput {
  known: string
  born: string
  nationality: string
  profile: ProfileKind
  role?: string
  mainPosition?: string
  mainClub?: string
}

/** The smallest valid document of a new person. */
export function newPersonDoc(input: NewPersonInput, almanacYear: number): Doc {
  const doc: Doc = {
    name: { known: input.known.trim() },
    born: input.born.trim(),
    nationality: input.nationality.trim(),
  }
  if (input.profile === 'player') {
    doc.player = defaultPlayerBlock({
      born: doc.born as string,
      almanacYear,
      mainClub: input.mainClub ?? '',
      role: input.role,
      mainPosition: input.mainPosition,
    })
  } else if (input.profile === 'coach') {
    doc.coach = defaultCoachBlock()
  } else {
    doc.referee = {}
  }
  return doc
}

/** The id a new person proposes from the name and birth year, avoiding taken ids. */
export function proposePersonId(known: string, born: string, taken: (id: string) => boolean): string {
  return personId(known.trim(), bornYear(born), taken)
}

/** Whether an id ends in the birth year (also before a clash suffix). */
export function idEndsInYear(id: string, year: number): boolean {
  return new RegExp(`-${year}(?:-(?:[2-9]|[1-9][0-9]+))?$`).test(id)
}

/** What is wrong with a person's id, or null when it is valid and free. */
export function idRuleProblem(id: string, born: string, taken: (id: string) => boolean): IdProblem {
  const s = id.trim()
  if (s === '') return 'required'
  if (s !== id || !validId('people', s)) return 'rule'
  const year = bornYear(born)
  if (year !== null && !idEndsInYear(s, year)) return 'year'
  if (taken(s)) return 'taken'
  return null
}

/** A new id for a duplicate of an existing person. */
export function duplicatePersonId(known: string, born: string, taken: (id: string) => boolean): string {
  return proposePersonId(known, born, taken)
}

/** Whether a position is allowed as a player's main position with `role`. */
export function positionAllowed(role: string, position: string): boolean {
  return role === 'goalkeeper' ? position === 'GK' : OUTFIELD_POSITIONS.includes(position) && MAIN_POSITIONS.includes(position)
}
