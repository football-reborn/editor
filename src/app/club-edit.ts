// Pure reads and edits of a club's document: the new club, its colours, crest, playable switch, kits and unknown fields.
import { normaliseColour, colourOr } from './colour.ts'
import { clubId } from '../core/ids.ts'
import { bornProblem, idEndsInYear, type IdProblem } from './new-person.ts'
import type { Doc } from '../core/types.ts'
import { docs, int, isDoc, setAt, text } from '../core/values.ts'
import {
  CLUB_COLOUR_KEYS, CLUB_CREST_CHARGES, CLUB_CREST_KEYS, CLUB_CREST_PARTITIONS, CLUB_KEYS, FORMER_NAME_KEYS, KIT_ERA_KEYS,
  KIT_KEYS, KIT_PATTERNS, SOURCE_KEYS, TROPHY_KEYS,
} from './schema-values.ts'

const DEFAULT_PRIMARY = '#efe6d4'
const DEFAULT_SECONDARY = '#1b1712'
const AREA_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** The year a founded value starts with, or null when it has none. */
export function foundedYear(founded: string): number | null {
  const m = /^(\d{4})/.exec(founded.trim())
  return m ? Number(m[1]) : null
}

export type FoundedProblem = 'format' | 'after' | null

/** What is wrong with an optional founding date, or null when it is empty or valid. */
export function foundedProblem(founded: string, almanacYear?: number): FoundedProblem {
  const s = founded.trim()
  if (s === '') return null
  if (bornProblem(s) !== null) return 'format'
  const year = foundedYear(s)
  if (almanacYear !== undefined && year !== null && year > almanacYear) return 'after'
  return null
}

/** Whether a club id ends in a four-digit year (also before a clash suffix). */
export function clubIdHasYear(id: string): boolean {
  return /-([0-9]{4})(?:-(?:[2-9]|[1-9][0-9]+))?$/.test(id)
}

/** What is wrong with a club's id, or null when it is valid and free. */
export function clubIdProblem(id: string, founded: string, taken: (id: string) => boolean): IdProblem {
  const s = id.trim()
  if (s === '') return 'required'
  if (s !== id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) || s.length > 80) return 'rule'
  const year = foundedYear(founded)
  if (year !== null && !idEndsInYear(s, year)) return 'year'
  if (taken(s)) return 'taken'
  return null
}

/** The id a new club proposes from the name and founding year, avoiding taken ids. */
export function proposeClubId(name: string, founded: string, taken: (id: string) => boolean): string {
  return clubId(name.trim(), foundedYear(founded), taken)
}

export interface NewClubInput {
  name: string
  country: string
  founded?: string
  primary?: string
  secondary?: string
  area?: string
}

/** The smallest valid document of a new club. */
export function newClubDoc(input: NewClubInput): Doc {
  const doc: Doc = { name: input.name.trim(), country: input.country.trim() }
  const founded = (input.founded ?? '').trim()
  if (founded !== '') doc.founded = founded
  const primary = normaliseColour(input.primary ?? '')
  const secondary = normaliseColour(input.secondary ?? '')
  if (primary !== null) {
    const colours: Doc = { primary }
    if (secondary !== null) colours.secondary = secondary
    doc.colours = colours
  } else if (secondary !== null) {
    doc.colours = { primary: secondary }
  }
  const area = (input.area ?? '').trim()
  if (area !== '') doc.area = area
  return doc
}

/** Whether a club is in the game's worlds; absent means true. */
export const playableOf = (doc: Doc): boolean => doc.playable !== false

/** Turns the playable switch on (removing the key) or off (storing false). */
export function setPlayable(doc: Doc, on: boolean): Doc {
  return setAt(doc, ['playable'], on ? undefined : false)
}

/** Sets one of the club's two colours, normalised; an empty primary removes the colours object. */
export function setClubColour(doc: Doc, key: 'primary' | 'secondary', value: string): Doc {
  const current = isDoc(doc.colours) ? doc.colours : {}
  const next: Doc = { ...current }
  const colour = normaliseColour(value)
  if (key === 'primary') {
    if (colour === null) return setAt(doc, ['colours'], undefined)
    next.primary = colour
  } else if (colour === null) {
    delete next.secondary
  } else {
    next.secondary = colour
  }
  if (text(next.primary) === null || text(next.primary) === '') return setAt(doc, ['colours'], undefined)
  return setAt(doc, ['colours'], next)
}

/** Sets one crest field; an empty value removes it and an empty crest leaves its key. */
export function setCrestField(doc: Doc, key: string, value: string): Doc {
  const current = isDoc(doc.crest) ? doc.crest : {}
  const next: Doc = { ...current }
  if (value.trim() === '') delete next[key]
  else next[key] = value.trim()
  if (Object.keys(next).length === 0) return setAt(doc, ['crest'], undefined)
  return setAt(doc, ['crest'], next)
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The partition and charge a club without a crest gets, chosen from its id. */
export function fallbackCrest(id: string): { partition: string; charge: string } {
  const h = hash(id)
  const partition = CLUB_CREST_PARTITIONS[h % CLUB_CREST_PARTITIONS.length] ?? 'plain'
  const charge = CLUB_CREST_CHARGES[(h >>> 8) % CLUB_CREST_CHARGES.length] ?? 'stella'
  return { partition, charge }
}

export interface CrestValues { primary: string; secondary: string; partition: string; charge: string }

/** The colours, partition and charge a club's crest is drawn with, falling back for missing values. */
export function crestValues(doc: Doc | null, id: string): CrestValues {
  const colours = isDoc(doc?.colours) ? doc.colours : null
  const crest = isDoc(doc?.crest) ? doc.crest : null
  const fallback = fallbackCrest(id)
  const partition = text(crest?.partition)
  const charge = text(crest?.charge)
  return {
    primary: colourOr(colours?.primary, DEFAULT_PRIMARY),
    secondary: colourOr(colours?.secondary, DEFAULT_SECONDARY),
    partition: partition !== null && CLUB_CREST_PARTITIONS.includes(partition) ? partition : fallback.partition,
    charge: charge !== null && CLUB_CREST_CHARGES.includes(charge) ? charge : fallback.charge,
  }
}

/** The crest values a club head carries, for a list row. */
export function crestValuesOfHead(head: {
  id: string; primary: string | null; secondary: string | null; crestPartition?: string | null; crestCharge?: string | null
}): CrestValues {
  const fallback = fallbackCrest(head.id)
  return {
    primary: colourOr(head.primary, DEFAULT_PRIMARY),
    secondary: colourOr(head.secondary, DEFAULT_SECONDARY),
    partition: head.crestPartition && CLUB_CREST_PARTITIONS.includes(head.crestPartition) ? head.crestPartition : fallback.partition,
    charge: head.crestCharge && CLUB_CREST_CHARGES.includes(head.crestCharge) ? head.crestCharge : fallback.charge,
  }
}

export interface KitDrawing {
  shirt: string
  pattern: string
  patternColour: string
  trim: string
  shorts: string
  socks: string
}

/** The colours and pattern of a kit, with the schema's fallbacks. */
export function kitDrawingOf(kit: Doc | null): KitDrawing {
  const shirt = colourOr(kit?.shirt, DEFAULT_PRIMARY)
  const pattern = text(kit?.pattern)
  const pat = pattern !== null && KIT_PATTERNS.includes(pattern) ? pattern : 'plain'
  return {
    shirt,
    pattern: pat,
    patternColour: colourOr(kit?.patternColour, shirt),
    trim: colourOr(kit?.trim, shirt),
    shorts: colourOr(kit?.shorts, shirt),
    socks: colourOr(kit?.socks, shirt),
  }
}

/** A new kit in the club's colours. */
export function newKitDoc(primary: string, secondary: string): Doc {
  return { shirt: colourOr(primary, DEFAULT_PRIMARY), shorts: colourOr(secondary, DEFAULT_PRIMARY), socks: colourOr(primary, DEFAULT_PRIMARY) }
}

/** The default pattern colour when a pattern other than plain is chosen: the club's secondary colour, or white. */
export function defaultPatternColour(doc: Doc): string {
  const colours = isDoc(doc.colours) ? doc.colours : null
  return colourOr(colours?.secondary, '#ffffff')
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

/** The fields of a club the editor does not know, and whatever `extensions` holds, for the read-only block. */
export function unknownFieldsOfClub(doc: Doc): Doc {
  const result: Doc = {}
  for (const key of Object.keys(doc)) {
    if (key === 'extensions' || CLUB_KEYS.includes(key)) continue
    result[key] = doc[key]
  }
  if (Object.hasOwn(doc, 'extensions')) result.extensions = doc.extensions
  const colours = isDoc(doc.colours) ? doc.colours : null
  if (colours) setIfAny(result, 'colours', pickUnknown(colours, CLUB_COLOUR_KEYS))
  const crest = isDoc(doc.crest) ? doc.crest : null
  if (crest) setIfAny(result, 'crest', pickUnknown(crest, CLUB_CREST_KEYS))
  setIfAny(result, 'formerNames', unknownRows(doc.formerNames, FORMER_NAME_KEYS))
  const kits: Doc = {}
  docs(doc.kits).forEach((era, index) => {
    const unknown = pickUnknown(era, KIT_ERA_KEYS)
    for (const which of ['home', 'away', 'third']) {
      const kit = isDoc(era[which]) ? era[which] as Doc : null
      if (kit) setIfAny(unknown, which, pickUnknown(kit, KIT_KEYS))
    }
    if (Object.keys(unknown).length > 0) kits[String(index)] = unknown
  })
  setIfAny(result, 'kits', kits)
  setIfAny(result, 'trophies', unknownRows(doc.trophies, TROPHY_KEYS))
  setIfAny(result, 'sources', unknownRows(doc.sources, SOURCE_KEYS))
  return result
}

/** Whether a string is an area id of the format. */
export const isAreaId = (s: string): boolean => s.length >= 1 && s.length <= 40 && AREA_ID.test(s)

/** The year at a number field's value, or undefined. */
export const yearValue = (v: unknown): number | undefined => int(v) ?? undefined
