// The validator's library for the browser: the same schemas, reader, validator, writer and commands, with no folder.
export { REFUSAL_CODES, isRefusalCode, type Note, type Refusal, type RefusalCode } from './codes.ts'
export { serialize, byCodePoint } from './canonical.ts'
export { builtOf, builtText, canonicalFiles, fingerprintOf, keptExtensions } from './build.ts'
export {
  BUILT_FILE,
  FOLDERS,
  fileOf,
  isCountry,
  readFiles,
  validId,
  type AlmanacFiles,
  type AlmanacSource,
  type FileContent,
  type Folder,
  type Unread,
} from './read.ts'
export {
  FORMAT_MAJOR,
  FORMAT_MINOR,
  FORMAT_VERSION,
  neededVersion,
  validateFiles,
  validateSource,
  versionOf,
  type Report,
} from './validate.ts'
export { DRAWN_STATURE, PER_CLUB, ROLES, sizeLines, sizeReport, type Role, type SizeReport, type WorldSize } from './sizes.ts'
export { MIGRATIONS, migrateFiles, moveGameFields, type MigrateFilesResult, type Migration } from './migrate.ts'
export { check, child, keyOrder, listOf, resolve, rootOf, type CheckOptions, type FileKind, type Node, type Schema, type Violation } from './schema.ts'
export { sha256 } from './sha256.ts'
export {
  buildAlmanac,
  buildReadResult,
  formatAlmanac,
  formatReadResult,
  migrateAlmanac,
  validateAlmanac,
  validateReadResult,
  type BuildAlmanacResult,
  type FormatAlmanacResult,
  type MigrateAlmanacResult,
  type ReadResult,
  type ValidateAlmanacResult,
} from './memory.ts'
