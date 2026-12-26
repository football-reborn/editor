// Pure checks and exports of an almanac held in memory: the files the library validates, the check summary, the
// repository zip and the built file.
import { zipSync } from 'fflate'

import { slugOf } from './ids.ts'
import {
  builtText,
  byCodePoint,
  canonicalFiles,
  sizeReport,
  validateFiles,
  versionFor,
  versionOf,
  type AlmanacFiles,
  type Note,
  type Refusal,
  type SizeReport,
} from './format.ts'
import type { PublishFile } from './publish.ts'
import type { AlmanacContent } from './types.ts'

const ENCODER = new TextEncoder()
/** A fixed timestamp so the same content always gives the same zip bytes. */
const FIXED_DATE = new Date(1980, 0, 1, 0, 0, 0)
const COMPRESSION = 6 as const
const BUILT_COMPACT_LIMIT = 38_000_000

export interface ContentCheck {
  refusals: Refusal[]
  notes: Note[]
  sizes: SizeReport
  version: string
}

/** The library's view of the almanac's files, sharing the stored maps. */
export function toFiles(content: AlmanacContent): AlmanacFiles {
  return {
    manifest: content.manifest,
    people: content.people,
    clubs: content.clubs,
    nations: content.nations,
  }
}

/** Validates the almanac without a built file, always reporting sizes and the version the content needs. */
export function checkContent(content: AlmanacContent): ContentCheck {
  const files = toFiles(content)
  const sizes = sizeReport(files)
  const { refusals, notes } = validateFiles(files, { build: false })
  return { refusals, notes, sizes, version: versionFor(files) }
}

/** The content with its manifest's formatVersion raised to a later minor when its fields need it; the same object otherwise. */
export function raised(content: AlmanacContent): AlmanacContent {
  const version = versionFor(toFiles(content))
  const declared = versionOf(content.manifest)
  const wantedVersion = versionOf({ formatVersion: version })
  if (declared && wantedVersion && declared.major === wantedVersion.major && wantedVersion.minor > declared.minor) {
    return { ...content, manifest: { ...content.manifest, formatVersion: version } }
  }
  return content
}

/** The repository's files for publishing: canonical files, the built file and the extras marked extra. */
export function repositoryFiles(content: AlmanacContent): PublishFile[] {
  const files = toFiles(content)
  const out: PublishFile[] = []
  const seen = new Set<string>()
  for (const { file, text } of canonicalFiles(files)) {
    seen.add(file)
    out.push({ path: file, bytes: ENCODER.encode(text) })
  }
  const built = builtText(files)
  const builtBytes = ENCODER.encode(built)
  const buildBytesOut = builtBytes.byteLength > BUILT_COMPACT_LIMIT
    ? ENCODER.encode(JSON.stringify(JSON.parse(built)))
    : builtBytes
  seen.add('build/almanac.json')
  out.push({ path: 'build/almanac.json', bytes: buildBytesOut })
  for (const [path, bytes] of content.extras) {
    if (seen.has(path)) continue
    seen.add(path)
    out.push({ path, bytes, extra: true })
  }
  return out
}

/** The repository zip: canonical almanac files, the built file when asked, and the extras, under one top folder. */
export function repositoryZip(content: AlmanacContent, folder: string, withBuild = true): Uint8Array {
  const files = toFiles(content)
  const root = folder.replace(/\/+$/, '') || 'almanac'
  const prefix = `${root}/`
  const entries = new Map<string, Uint8Array>()
  for (const { file, text } of canonicalFiles(files)) entries.set(`${prefix}${file}`, ENCODER.encode(text))
  if (withBuild) entries.set(`${prefix}build/almanac.json`, ENCODER.encode(builtText(files)))
  for (const [path, bytes] of content.extras) {
    const full = `${prefix}${path}`
    if (!entries.has(full)) entries.set(full, bytes)
  }
  const zippable: Record<string, [Uint8Array, { level: 6; mtime: Date }]> = {}
  for (const path of [...entries.keys()].sort(byCodePoint)) {
    zippable[path] = [entries.get(path)!, { level: COMPRESSION, mtime: FIXED_DATE }]
  }
  return zipSync(zippable)
}

/** The built file's bytes. */
export function buildBytes(content: AlmanacContent): Uint8Array {
  return ENCODER.encode(builtText(toFiles(content)))
}

/** The almanac's name as a file or folder name, or `almanac` when it has no slug. */
export function zipName(name: string): string {
  const slug = slugOf(name)
  return slug === '' ? 'almanac' : slug
}
