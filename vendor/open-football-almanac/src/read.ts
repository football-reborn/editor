// Reads an almanac's files by path: manifest.json, people/, clubs/, nations/ and build/almanac.json. It reads no file it
// does not own, and reports each problem as a refusal instead of throwing. Anything else at the top of the folder (a
// README, a licence, .git) is the repository's and is left alone.
import type { Refusal } from './codes.ts'
import { listOf, type FileKind } from './schema.ts'

export const MAX_FILE_BYTES = 1024 * 1024
export const MAX_BUILT_BYTES = 512 * 1024 * 1024
export const BUILT_FILE = 'build/almanac.json'
export const SQLITE_FILE = 'build/almanac.sqlite'

/** The folders of an almanac, the kind of file each holds, and how a file's name is checked. */
export const FOLDERS = { people: 'person', clubs: 'club', nations: 'nation' } as const satisfies Record<string, FileKind>
export type Folder = keyof typeof FOLDERS

const PERSON_ID = /^([a-z0-9]+-)+[0-9]{4}(-[2-9]|-[1-9][0-9]+)?$/
const CLUB_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
let countries: Set<string> | null = null
/** Whether a code is one of the format's countries (docs/format.md, Countries). */
export const isCountry = (code: string) => (countries ??= new Set(listOf('person', 'nationality'))).has(code)

/** Whether a file name (without .json) is a valid id for its folder. */
export function validId(folder: Folder, id: string): boolean {
  if (id.length > 80) return false
  if (folder === 'people') return PERSON_ID.test(id)
  if (folder === 'clubs') return CLUB_ID.test(id)
  return isCountry(id)
}

/** An almanac as read from its folder: each file's parsed content by id; absent or unreadable files are left out. */
export interface AlmanacFiles {
  manifest?: unknown
  people: Map<string, unknown>
  clubs: Map<string, unknown>
  nations: Map<string, unknown>
  /** build/almanac.json's text, when present. */
  built?: string
}

/** The path, relative to the almanac's folder, of a file of a folder. */
export const fileOf = (folder: Folder, id: string) => `${folder}/${id}.json`

/** What the folder reader found in a file's place and did not read. */
export type Unread = { unread: 'link' } | { unread: 'not-a-file' } | { unread: 'too-large'; bytes: number }
/** A file's text, or its bytes. */
export type FileContent = string | Uint8Array
/** An almanac by repository path: `manifest.json`, `people/<id>.json`, `build/almanac.json`, ... A Map, or Object.entries of an object. */
export type AlmanacSource = Iterable<readonly [string, FileContent | Unread]>

/** What stands at one name: a file's content, or a folder. */
interface Child { folder: boolean; value?: FileContent | Unread }
/** One of the format's folders: whether something other than a folder is in its place, and what it holds by name. */
interface FolderState { exact: boolean; children: Map<string, Child> }

const isUnread = (value: FileContent | Unread): value is Unread => typeof value !== 'string' && 'unread' in value

function childOf(map: Map<string, Child>, name: string): Child {
  let child = map.get(name)
  if (!child) map.set(name, (child = { folder: false }))
  return child
}
function addDirect(map: Map<string, Child>, name: string, value: FileContent | Unread): void {
  const child = childOf(map, name)
  child.folder = false
  child.value = value
}
function addFolder(map: Map<string, Child>, name: string): void {
  childOf(map, name).folder = true
}

function utf8ByteLength(text: string): number {
  let bytes = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        i++
      } else bytes += 3
    } else bytes += 3
  }
  return bytes
}

/** The byte length when a string is over the limit, or null when it fits. */
function stringOverLimit(text: string, limit: number): number | null {
  if (text.length * 3 <= limit) return null
  const bytes = utf8ByteLength(text)
  return bytes > limit ? bytes : null
}

function accept(value: FileContent | Unread, file: string, limit: number, refusals: Refusal[]): FileContent | undefined {
  if (isUnread(value)) {
    if (value.unread === 'link') refusals.push({ code: 'layout', file, pointer: '', message: 'is a link: an almanac holds plain files only' })
    else if (value.unread === 'not-a-file') refusals.push({ code: 'layout', file, pointer: '', message: 'is not a file' })
    else refusals.push({ code: 'too-large', file, pointer: '', message: `is ${value.bytes} bytes, at most ${limit}` })
    return undefined
  }
  if (typeof value === 'string') {
    const bytes = stringOverLimit(value, limit)
    if (bytes !== null) {
      refusals.push({ code: 'too-large', file, pointer: '', message: `is ${bytes} bytes, at most ${limit}` })
      return undefined
    }
  } else if (value.length > limit) {
    refusals.push({ code: 'too-large', file, pointer: '', message: `is ${value.length} bytes, at most ${limit}` })
    return undefined
  }
  return value
}

function parse(content: FileContent, file: string, refusals: Refusal[]): unknown {
  let decoded: string
  if (typeof content === 'string') {
    decoded = content.startsWith('\uFEFF') ? content.slice(1) : content
  } else {
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(content)
    } catch {
      refusals.push({ code: 'not-json', file, pointer: '', message: 'is not UTF-8 text' })
      return undefined
    }
  }
  try {
    return JSON.parse(decoded)
  } catch (error) {
    refusals.push({ code: 'not-json', file, pointer: '', message: `is not JSON: ${(error as Error).message}` })
    return undefined
  }
}

/**
 * Reads an almanac's files from a source by repository path. The refusals cover its layout and the files that cannot be
 * read as JSON: a path under a file's name stands for a folder in that place, and a path that ends in / for a folder.
 */
export function readFiles(source: AlmanacSource): { files: AlmanacFiles; refusals: Refusal[] } {
  const refusals: Refusal[] = []
  const files: AlmanacFiles = { people: new Map(), clubs: new Map(), nations: new Map() }
  const folderNames = Object.keys(FOLDERS) as Folder[]
  const folders: Record<Folder, FolderState> = {
    people: { exact: false, children: new Map() },
    clubs: { exact: false, children: new Map() },
    nations: { exact: false, children: new Map() },
  }
  const build: FolderState = { exact: false, children: new Map() }
  let manifest: Child | undefined

  const addUnder = (state: FolderState, inner: string, value: FileContent | Unread) => {
    if (inner === '') return
    const slash = inner.indexOf('/')
    if (slash === -1) addDirect(state.children, inner, value)
    else addFolder(state.children, inner.slice(0, slash))
  }

  for (const [path, value] of source) {
    if (path === 'manifest.json') {
      manifest = { folder: false, value }
      continue
    }
    if (path.startsWith('manifest.json/')) {
      if (!manifest) manifest = { folder: true }
      continue
    }
    if (path === 'build') {
      build.exact = true
      continue
    }
    if (path.startsWith('build/')) {
      addUnder(build, path.slice('build/'.length), value)
      continue
    }
    const folder = folderNames.find((name) => path === name || path.startsWith(`${name}/`))
    if (!folder) continue
    if (path === folder) {
      folders[folder].exact = true
      continue
    }
    addUnder(folders[folder], path.slice(folder.length + 1), value)
  }

  if (!manifest) {
    refusals.push({ code: 'layout', file: 'manifest.json', pointer: '', message: 'is absent: every almanac has one' })
  } else if (manifest.folder) {
    refusals.push({ code: 'layout', file: 'manifest.json', pointer: '', message: 'is not a file' })
  } else {
    const content = accept(manifest.value!, 'manifest.json', MAX_FILE_BYTES, refusals)
    if (content !== undefined) files.manifest = parse(content, 'manifest.json', refusals)
  }

  for (const folder of folderNames) {
    const state = folders[folder]
    if (state.exact) {
      refusals.push({ code: 'layout', file: folder, pointer: '', message: 'is not a folder' })
      continue
    }
    for (const name of [...state.children.keys()].sort()) {
      const file = `${folder}/${name}`
      const child = state.children.get(name)!
      if (!name.endsWith('.json') || name.startsWith('.')) {
        refusals.push({ code: 'layout', file, pointer: '', message: `is not an almanac file: ${folder}/ holds <id>.json files only` })
        continue
      }
      if (child.folder) {
        refusals.push({ code: 'layout', file, pointer: '', message: 'is not a file' })
        continue
      }
      const content = accept(child.value!, file, MAX_FILE_BYTES, refusals)
      if (content === undefined) continue
      const id = name.slice(0, -'.json'.length)
      if (!validId(folder, id)) {
        refusals.push({
          code: 'id',
          file,
          pointer: '',
          message: folder === 'nations' ? `${id} is not a country code of the format` : `${id} is not an id: lowercase a-z, digits and single hyphens${folder === 'people' ? ', ending in the birth year' : ''}`,
        })
      }
      const value = parse(content, file, refusals)
      if (value !== undefined) files[folder].set(id, value)
    }
  }

  if (build.exact) {
    refusals.push({ code: 'layout', file: 'build', pointer: '', message: 'is not a folder' })
  } else {
    for (const name of [...build.children.keys()].sort()) {
      const file = `build/${name}`
      const child = build.children.get(name)!
      if (file === SQLITE_FILE) continue
      if (file === BUILT_FILE) {
        if (child.folder) {
          refusals.push({ code: 'layout', file, pointer: '', message: 'is not a file' })
          continue
        }
        const content = accept(child.value!, file, MAX_BUILT_BYTES, refusals)
        if (content === undefined) continue
        files.built = typeof content === 'string' ? content : new TextDecoder('utf-8', { ignoreBOM: true }).decode(content)
        continue
      }
      refusals.push({ code: 'layout', file, pointer: '', message: 'is not a file of the build: build/ holds almanac.json and, made on request, almanac.sqlite' })
    }
  }

  return { files, refusals }
}
