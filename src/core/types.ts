// The shapes the storage, the worker and the pages share. An almanac is kept as the format's own files, one JSON document
// a record, and is untrusted: any value inside a Doc may be missing or of the wrong type.

export type Folder = 'people' | 'clubs' | 'nations'
export const FOLDER_NAMES: readonly Folder[] = ['people', 'clubs', 'nations']
export type Doc = Record<string, unknown>

/** Where a working copy came from. `label` is a file's name, a repository with its version, or the copied almanac's name. */
export interface Origin { type: 'new' | 'file' | 'build' | 'github' | 'copy'; label: string }

/** A working copy as the list of almanacs shows it. */
export interface AlmanacInfo {
  key: string
  /** The manifest's name. */
  name: string
  origin: Origin
  createdAt: number
  changedAt: number
  /** Grows by one at every change. */
  revision: number
  /** The revision last exported and when; null before the first export. */
  exported: { revision: number; at: number } | null
  people: number
  clubs: number
  nations: number
}

export interface PersonHead {
  id: string
  name: string
  born: number | null
  nationality: string
  role: string | null
  position: string | null
  stature: number | null
  coach: boolean
  referee: boolean
  mainClub: string | null
  /** Every club id and country code the person's rows refer to, each once. */
  teams: string[]
}
export interface ClubHead {
  id: string
  name: string
  country: string
  founded: number | null
  area: string | null
  playable: boolean
  primary: string | null
  secondary: string | null
  /** The crest's partition and charge when the club holds them, for its list row. */
  crestPartition?: string | null
  crestCharge?: string | null
}
export interface NationHead { id: string; trophies: number }
export interface Heads { people: PersonHead[]; clubs: ClubHead[]; nations: NationHead[] }

/** A whole almanac's documents, ready to be stored; `extras` are the repository's other files (README, licence, ...). */
export interface AlmanacContent {
  manifest: Doc
  people: Map<string, Doc>
  clubs: Map<string, Doc>
  nations: Map<string, Doc>
  extras: Map<string, Uint8Array>
}

/** A file an import left out, and why. */
export interface Skipped { path: string; reason: 'not-json' | 'too-large' | 'layout' | 'path' | 'too-many' }
