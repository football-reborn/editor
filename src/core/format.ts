// The one module that reaches the vendored format library, re-exporting what the editor uses and adding versionFor.
import {
  builtText,
  byCodePoint,
  canonicalFiles,
  check,
  child,
  fileOf,
  FORMAT_MAJOR,
  FORMAT_MINOR,
  FORMAT_VERSION,
  isCountry,
  keyOrder,
  listOf,
  neededVersion,
  resolve,
  rootOf,
  sizeReport,
  validId,
  validateFiles,
  versionOf,
  type AlmanacFiles,
  type FileContent,
  type FileKind,
  type Folder,
  type Node,
  type Note,
  type Refusal,
  type RefusalCode,
  type Role,
  type Schema,
  type SizeReport,
  type Unread,
  type WorldSize,
} from '../../vendor/open-football-almanac/src/browser.ts'

export {
  builtText,
  byCodePoint,
  canonicalFiles,
  check,
  child,
  fileOf,
  FORMAT_MAJOR,
  FORMAT_MINOR,
  FORMAT_VERSION,
  isCountry,
  keyOrder,
  listOf,
  neededVersion,
  resolve,
  rootOf,
  sizeReport,
  validId,
  validateFiles,
  versionOf,
}
export type {
  AlmanacFiles, FileContent, FileKind, Folder, Node, Note, Refusal, RefusalCode, Role, Schema, SizeReport, Unread, WorldSize,
}

const manifestVersion = (manifest: unknown): string | null => {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return null
  const value = (manifest as Record<string, unknown>).formatVersion
  return typeof value === 'string' ? value : null
}

/** The manifest's formatVersion, or the version neededVersion asks for when that is a later minor of the same major. */
export function versionFor(files: AlmanacFiles): string {
  const declaredText = manifestVersion(files.manifest)
  const declared = versionOf(files.manifest)
  const needed = neededVersion(files)
  if (declared === null || declaredText === null) return needed
  const neededParsed = versionOf({ formatVersion: needed })
  if (neededParsed && neededParsed.major === declared.major && neededParsed.minor > declared.minor) return needed
  return declaredText
}
