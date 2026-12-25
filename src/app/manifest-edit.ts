// Pure reads and edits of the manifest: its areas across the clubs, buildExtensions rows, authors, the main-club area rule and
// the fields the editor does not know.
import { slugOf } from '../core/ids.ts'
import type { ClubHead, Doc, PersonHead } from '../core/types.ts'
import { docs, isDoc, setAt, text } from '../core/values.ts'
import { AREA_KEYS, MANIFEST_KEYS } from './schema-values.ts'

export interface AreaRow { id: string; name: string }

/** The areas the manifest lists, ignoring malformed rows. */
export function manifestAreas(manifest: Doc | null): AreaRow[] {
  if (!manifest) return []
  return docs(manifest.areas).map((row) => ({ id: text(row.id) ?? '', name: text(row.name) ?? '' }))
}

/** The id an area proposes from its name, avoiding taken ids. */
export function proposeAreaId(name: string, taken: (id: string) => boolean): string {
  const base = slugOf(name).slice(0, 40).replace(/-+$/, '')
  if (base === '') return ''
  if (!taken(base)) return base
  for (let n = 2; ; n++) {
    const suffix = `-${n}`
    const cut = base.slice(0, Math.max(1, 40 - suffix.length)).replace(/-+$/, '')
    const id = `${cut}${suffix}`
    if (!taken(id)) return id
  }
}

/** Removes an area from the manifest; an empty list leaves its key. */
export function removeAreaFromManifest(manifest: Doc, areaId: string): Doc {
  const rows = docs(manifest.areas)
  const next = rows.filter((row) => text(row.id) !== areaId)
  if (next.length === rows.length) return manifest
  return next.length === 0 ? setAt(manifest, ['areas'], undefined) : setAt(manifest, ['areas'], next)
}

/** Renames an area's id in the manifest, keeping the rest of its row. */
export function renameAreaInManifest(manifest: Doc, from: string, to: string): Doc {
  if (from === to) return manifest
  const rows = docs(manifest.areas)
  let changed = false
  const next = rows.map((row) => {
    if (text(row.id) !== from) return row
    changed = true
    return { ...row, id: to }
  })
  return changed ? setAt(manifest, ['areas'], next) : manifest
}

/** Clears a club's area when it names the removed area. */
export function removeAreaFromClubDoc(doc: Doc, areaId: string): Doc {
  return text(doc.area) === areaId ? setAt(doc, ['area'], undefined) : doc
}

/** Changes a club's area when it names the renamed area. */
export function renameAreaInClubDoc(doc: Doc, from: string, to: string): Doc {
  return text(doc.area) === from ? setAt(doc, ['area'], to) : doc
}

/** Removes an area from the manifest and from every club that names it. */
export function removeAreaEverywhere(
  manifest: Doc, areaId: string, clubs: ReadonlyMap<string, Doc>,
): { manifest: Doc; clubs: Map<string, Doc>; changed: number } {
  const nextClubs = new Map<string, Doc>()
  let changed = 0
  for (const [id, doc] of clubs) {
    const next = removeAreaFromClubDoc(doc, areaId)
    if (next !== doc) changed++
    nextClubs.set(id, next)
  }
  return { manifest: removeAreaFromManifest(manifest, areaId), clubs: nextClubs, changed }
}

/** Renames an area id in the manifest and in every club that names it. */
export function renameAreaEverywhere(
  manifest: Doc, from: string, to: string, clubs: ReadonlyMap<string, Doc>,
): { manifest: Doc; clubs: Map<string, Doc>; changed: number } {
  const nextClubs = new Map<string, Doc>()
  let changed = 0
  for (const [id, doc] of clubs) {
    const next = renameAreaInClubDoc(doc, from, to)
    if (next !== doc) changed++
    nextClubs.set(id, next)
  }
  return { manifest: renameAreaInManifest(manifest, from, to), clubs: nextClubs, changed }
}

/** The main clubs that are in the game and still have no area. */
export function mainClubsWithoutArea(clubs: readonly ClubHead[], people: readonly PersonHead[]): ClubHead[] {
  const main = new Set(people.map((person) => person.mainClub).filter((id): id is string => id !== null && id !== ''))
  return clubs.filter((club) => main.has(club.id) && club.playable && (club.area === null || club.area === ''))
}

/** The manifest's formatVersion raised to 1.2 when it holds areas, a field added in 1.2. */
export function versionForFields(manifest: Doc): Doc {
  if (!Array.isArray(manifest.areas) || manifest.areas.length === 0) return manifest
  const version = text(manifest.formatVersion)
  const match = version !== null ? /^([0-9]+)\.([0-9]+)$/.exec(version) : null
  if (!match) return manifest
  const major = Number(match[1])
  const minor = Number(match[2])
  if (major === 1 && minor < 2) return { ...manifest, formatVersion: '1.2' }
  return manifest
}

/** The manifest's authors as strings. */
export function manifestAuthors(manifest: Doc | null): string[] {
  if (!manifest || !Array.isArray(manifest.authors)) return []
  return manifest.authors.filter((name): name is string => typeof name === 'string')
}

/** Replaces the authors list; an empty list leaves its key. */
export function setManifestAuthors(manifest: Doc, authors: readonly string[]): Doc {
  const next = authors.map((name) => name.trim()).filter((name) => name !== '')
  return next.length === 0 ? setAt(manifest, ['authors'], undefined) : setAt(manifest, ['authors'], next)
}

export interface BuildExtensionRow { key: string; members: string[] }

/** The manifest's buildExtensions as rows of a key and its members. */
export function buildExtensionRows(manifest: Doc | null): BuildExtensionRow[] {
  if (!manifest || !isDoc(manifest.buildExtensions)) return []
  return Object.entries(manifest.buildExtensions).map(([key, value]) => ({
    key,
    members: Array.isArray(value) ? value.filter((member): member is string => typeof member === 'string') : [],
  }))
}

/** The manifest's buildExtensions object from rows; rows with an empty key are left out. */
export function buildExtensionsDoc(rows: readonly BuildExtensionRow[]): Doc | undefined {
  const out: Doc = {}
  for (const row of rows) {
    const key = row.key.trim()
    if (key === '') continue
    const members: string[] = []
    for (const member of row.members) {
      const m = member.trim()
      if (m !== '' && !members.includes(m)) members.push(m)
    }
    out[key] = members
  }
  return Object.keys(out).length === 0 ? undefined : out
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

/** The manifest's fields the editor does not know, and whatever `extensions` holds, for the read-only block. */
export function unknownFieldsOfManifest(doc: Doc): Doc {
  const result: Doc = {}
  for (const key of Object.keys(doc)) {
    if (key === 'extensions' || MANIFEST_KEYS.includes(key)) continue
    result[key] = doc[key]
  }
  if (Object.hasOwn(doc, 'extensions')) result.extensions = doc.extensions
  setIfAny(result, 'areas', unknownRows(doc.areas, AREA_KEYS))
  return result
}
