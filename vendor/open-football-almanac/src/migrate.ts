// `ofa migrate`: brings an almanac of an older major version to the current one. Only a major version needs a migration
// (docs/format.md, Versioning); 1.0 is the first, so the chain is empty until a 2.0 exists. Each step takes the files of
// one major version and returns those of the next.
//
// Two rewrites run on every 1.x almanac as well: three fields of one application sat in the format's drafts of 1.0 and
// left it before 1.0 was published (`moveGameFields`), and `formatVersion` rises to the newest minor version whose
// fields the almanac holds when it declares an older one.
import { byCodePoint } from './canonical.ts'
import type { Refusal } from './codes.ts'
import type { AlmanacFiles } from './read.ts'
import { minorOf } from './schema.ts'
import { FORMAT_MAJOR, FORMAT_MINOR, FORMAT_VERSION, neededVersion, validateFiles, versionOf } from './validate.ts'

/** A step from one major version to the next: it rewrites the files' content and sets the manifest's formatVersion. */
export type Migration = (files: AlmanacFiles) => AlmanacFiles

/** The chain of migrations, by the major version each starts from. */
export const MIGRATIONS: Record<number, Migration> = {}

/**
 * The fields of Football Reborn that the drafts of 1.0 held at the top of a file: a person's `dnaCode`, a club's
 * `cloneName` and `cloneShortName`. They belong to that application, so they live under its key in `extensions`.
 */
export const GAME_FIELDS_OF_1_0 = { key: 'footballReborn', people: ['dnaCode'], clubs: ['cloneName', 'cloneShortName'] } as const

type Doc = Record<string, unknown>
const isDoc = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Moves the fields of GAME_FIELDS_OF_1_0 from the top of each file into `extensions.footballReborn`, replacing a value of the
 * same name already there, and adds the members it moved to the manifest's `buildExtensions`, so the built file carries them
 * as it did. Changes the files in place and returns the members moved; a folder already moved gives none and is unchanged.
 */
export function moveGameFields(files: AlmanacFiles): string[] {
  const { key } = GAME_FIELDS_OF_1_0
  const moved = new Set<string>()
  for (const folder of ['people', 'clubs'] as const) {
    for (const file of files[folder].values()) {
      if (!isDoc(file)) continue
      for (const field of GAME_FIELDS_OF_1_0[folder]) {
        if (!Object.hasOwn(file, field)) continue
        const extensions = isDoc(file.extensions) ? file.extensions : (file.extensions = {})
        if (extensions[key] !== undefined && !isDoc(extensions[key])) continue
        const ours = (extensions[key] ??= {}) as Doc
        ours[field] = file[field]
        delete file[field]
        moved.add(field)
      }
    }
  }
  if (moved.size && isDoc(files.manifest)) {
    const manifest = files.manifest
    const rule = isDoc(manifest.buildExtensions) ? manifest.buildExtensions : (manifest.buildExtensions = {})
    const listed = Array.isArray(rule[key]) ? (rule[key] as unknown[]) : []
    rule[key] = [...new Set([...listed, ...moved])].sort((a, b) => byCodePoint(String(a), String(b)))
  }
  return [...moved].sort(byCodePoint)
}

export interface MigrateFilesResult {
  from: string | null
  to: string
  moved: string[]
  refusals: Refusal[]
  files: AlmanacFiles
}

/** Migrates an almanac already read, changing the files given in place, and returns them with the refusals of the result. */
export function migrateFiles(files: AlmanacFiles, chain: Record<number, Migration> = MIGRATIONS): MigrateFilesResult {
  return migrateRead({ files, refusals: [] }, chain)
}

/** Migrates an almanac read with its reader's refusals, writing nothing. */
export function migrateRead(read: { files: AlmanacFiles; refusals: Refusal[] }, chain: Record<number, Migration> = MIGRATIONS): MigrateFilesResult {
  const { files, refusals } = read
  const version = versionOf(files.manifest)
  const from = version ? `${version.major}.${version.minor}` : null
  const refuse = (message: string): MigrateFilesResult => ({
    from,
    to: FORMAT_VERSION,
    moved: [],
    files,
    refusals: [...refusals, { code: 'format-version', file: 'manifest.json', pointer: '/formatVersion', message }],
  })
  if (refusals.length) return { from, to: FORMAT_VERSION, moved: [], files, refusals }
  if (!version) return refuse('cannot be read: write it as MAJOR.MINOR, such as 1.1')
  if (version.major > FORMAT_MAJOR) return refuse(`${from} is newer than this validator, which reads ${FORMAT_MAJOR}.x`)

  let current = files
  for (let major = version.major; major < FORMAT_MAJOR; major++) {
    const step = chain[major]
    if (!step) return refuse(`no migration leads from ${major}.x to ${major + 1}.0`)
    current = step(current)
  }
  const moved = moveGameFields(current)
  const declared = versionOf(current.manifest)
  if (isDoc(current.manifest) && declared?.major === FORMAT_MAJOR && declared.minor < FORMAT_MINOR) {
    const needed = neededVersion(current)
    if (minorOf(needed)! > declared.minor) current.manifest.formatVersion = needed
  }
  // Refuse to write a result the current version would refuse; the almanac on disk stays as it was.
  const check = validateFiles(current, { build: false })
  if (check.refusals.length) return { from, to: FORMAT_VERSION, moved: [], files: current, refusals: check.refusals }
  const after = versionOf(current.manifest)
  return { from, to: after ? `${after.major}.${after.minor}` : FORMAT_VERSION, moved, files: current, refusals: [] }
}
