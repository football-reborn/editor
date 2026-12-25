// The built file: the whole almanac in one JSON file, build/almanac.json, which an application downloads. It holds the
// manifest, the people, the clubs and the nations by id, without their `extensions`, and the fingerprint of the files it was
// built from. Of `extensions` it keeps only the members the manifest's `buildExtensions` names, gathered in its own
// `extensions` by key, then by kind, member and id, so an application finds its own values under its own key and no
// others'. The same files always give the same bytes.
import { serialize, byCodePoint } from './canonical.ts'
import { FOLDERS, fileOf, type AlmanacFiles, type Folder } from './read.ts'
import type { FileKind } from './schema.ts'
import { sha256 } from './sha256.ts'

/** Every almanac file's path, kind and content, in code point order of the paths. */
function entries(files: AlmanacFiles): { file: string; kind: FileKind; value: unknown }[] {
  const out: { file: string; kind: FileKind; value: unknown }[] = [{ file: 'manifest.json', kind: 'manifest', value: files.manifest }]
  for (const folder of Object.keys(FOLDERS) as Folder[]) {
    for (const [id, value] of files[folder]) out.push({ file: fileOf(folder, id), kind: FOLDERS[folder], value })
  }
  return out.sort((a, b) => byCodePoint(a.file, b.file))
}

/** Every almanac file's path and canonical text, in code point order of the paths. */
export function canonicalFiles(files: AlmanacFiles): { file: string; text: string }[] {
  return entries(files).map(({ file, kind, value }) => ({ file, text: serialize(kind, value) }))
}

/**
 * The fingerprint of an almanac: sha256 over one line per file, `<sha256 of its canonical text> <path>\n`, in code point
 * order of the paths. It reads the files' content, so the way a file is laid out does not change it. One file's text is
 * held at a time.
 */
export function fingerprintOf(files: AlmanacFiles): string {
  return `sha256:${sha256(entries(files).map(({ file, kind, value }) => `${sha256(serialize(kind, value))} ${file}\n`).join(''))}`
}

const withoutExtensions = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const { extensions: _extensions, ...rest } = value as Record<string, unknown>
  return rest
}

const mapOf = (entries: Map<string, unknown>) =>
  Object.fromEntries([...entries.keys()].sort(byCodePoint).map((id) => [id, withoutExtensions(entries.get(id))]))

type Doc = Record<string, unknown>
const isDoc = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v)
const nonEmpty = (doc: Doc) => (Object.keys(doc).length ? doc : undefined)

/**
 * The members of `extensions` the manifest's `buildExtensions` names, from every file that holds one: by key, then
 * `manifest` with each member's value, and `people`, `clubs` and `nations` with each member's values by id. Undefined when
 * no file holds a named member.
 */
export function keptExtensions(files: AlmanacFiles): Doc | undefined {
  const manifest = isDoc(files.manifest) ? files.manifest : {}
  const rule = isDoc(manifest.buildExtensions) ? manifest.buildExtensions : {}
  const out: Doc = {}
  for (const key of Object.keys(rule).sort(byCodePoint)) {
    const members = Array.isArray(rule[key]) ? [...new Set((rule[key] as unknown[]).filter((m): m is string => typeof m === 'string'))].sort(byCodePoint) : []
    const own = (file: unknown): Doc | undefined => {
      const ext = isDoc(file) && isDoc(file.extensions) ? file.extensions[key] : undefined
      return isDoc(ext) ? ext : undefined
    }
    const kinds: Doc = {}
    const top = own(manifest)
    const fromManifest = top ? nonEmpty(Object.fromEntries(members.filter((m) => Object.hasOwn(top, m)).map((m) => [m, top[m]]))) : undefined
    if (fromManifest) kinds.manifest = fromManifest
    for (const folder of Object.keys(FOLDERS) as Folder[]) {
      const ids = [...files[folder].keys()].sort(byCodePoint)
      const byMember: Doc = {}
      for (const member of members) {
        const byId: Doc = {}
        for (const id of ids) {
          const ext = own(files[folder].get(id))
          if (ext && Object.hasOwn(ext, member)) byId[id] = ext[member]
        }
        if (Object.keys(byId).length) byMember[member] = byId
      }
      if (Object.keys(byMember).length) kinds[folder] = byMember
    }
    if (Object.keys(kinds).length) out[key] = kinds
  }
  return nonEmpty(out)
}

/** The built file's content for an almanac that passed validation. */
export function builtOf(files: AlmanacFiles) {
  const manifest = files.manifest as Record<string, unknown>
  const extensions = keptExtensions(files)
  return {
    formatVersion: manifest.formatVersion,
    fingerprint: fingerprintOf(files),
    manifest: withoutExtensions(manifest),
    people: mapOf(files.people),
    clubs: mapOf(files.clubs),
    nations: mapOf(files.nations),
    ...(extensions ? { extensions } : {}),
  }
}

/** The built file's canonical text. */
export const builtText = (files: AlmanacFiles) => serialize('built', builtOf(files))
