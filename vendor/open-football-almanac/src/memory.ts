// The validator's commands on an almanac held in memory: validate, build, format and migrate a source of files, with no
// folder and no writing.
import { builtText, canonicalFiles } from './build.ts'
import type { Note, Refusal } from './codes.ts'
import { MIGRATIONS, migrateRead, type Migration } from './migrate.ts'
import { readFiles, type AlmanacFiles, type AlmanacSource } from './read.ts'
import { sizeReport, type SizeReport } from './sizes.ts'
import { validateRead } from './validate.ts'

export interface ReadResult {
  files: AlmanacFiles
  refusals: Refusal[]
}

export interface ValidateAlmanacResult {
  refusals: Refusal[]
  notes: Note[]
  files: AlmanacFiles
  sizes?: SizeReport
}

/** `ofa validate` on an almanac already read. */
export function validateReadResult(read: ReadResult): ValidateAlmanacResult {
  const report = validateRead(read)
  return {
    refusals: report.refusals,
    notes: report.notes,
    files: report.files,
    ...(report.refusals.length ? {} : { sizes: sizeReport(report.files) }),
  }
}

/** `ofa validate` on a source. */
export function validateAlmanac(source: AlmanacSource): ValidateAlmanacResult {
  return validateReadResult(readFiles(source))
}

export interface BuildAlmanacResult {
  refusals: Refusal[]
  notes: Note[]
  files: AlmanacFiles
  sizes?: SizeReport
  text?: string
}

/** `ofa build` on an almanac already read, without comparing build/. */
export function buildReadResult(read: ReadResult): BuildAlmanacResult {
  const report = validateRead(read, { build: false })
  if (report.refusals.length) return { refusals: report.refusals, notes: report.notes, files: read.files }
  return {
    refusals: report.refusals,
    notes: report.notes,
    files: read.files,
    sizes: sizeReport(read.files),
    text: builtText(read.files),
  }
}

/** `ofa build` on a source. */
export function buildAlmanac(source: AlmanacSource): BuildAlmanacResult {
  return buildReadResult(readFiles(source))
}

export interface FormatAlmanacResult {
  refusals: Refusal[]
  files: { file: string; text: string }[]
}

/** `ofa format` on an almanac already read. */
export function formatReadResult(read: ReadResult): FormatAlmanacResult {
  const { files, refusals } = read
  if (refusals.length || files.manifest === undefined) return { refusals, files: [] }
  return { refusals: [], files: canonicalFiles(files) }
}

/** `ofa format` on a source. */
export function formatAlmanac(source: AlmanacSource): FormatAlmanacResult {
  return formatReadResult(readFiles(source))
}

export interface MigrateAlmanacResult {
  from: string | null
  to: string
  moved: string[]
  refusals: Refusal[]
  files: { file: string; text: string }[]
}

/** `ofa migrate` on a source. */
export function migrateAlmanac(source: AlmanacSource, chain: Record<number, Migration> = MIGRATIONS): MigrateAlmanacResult {
  const result = migrateRead(readFiles(source), chain)
  return {
    from: result.from,
    to: result.to,
    moved: result.moved,
    refusals: result.refusals,
    files: result.refusals.length ? [] : canonicalFiles(result.files),
  }
}
