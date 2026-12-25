// Pure edits of a person's document: optional fields leave their key when emptied, empty lists and objects leave too, and a
// profile switch adds its smallest valid block or removes it.
import type { Doc } from '../core/types.ts'
import { docs, getAt, isDoc, setAt, text, type Path } from '../core/values.ts'
import { smallestProfile, type ProfileKind } from './new-person.ts'

/** Sets an optional value, removing its key when the value is empty. */
export function setOptional(doc: Doc, path: Path, value: unknown): Doc {
  if (value === undefined || value === '') return setAt(doc, path, undefined)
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
