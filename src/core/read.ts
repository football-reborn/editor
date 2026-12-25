// Reading zips, folders and built files into an almanac, with safe paths and size limits.

import { unzipSync, type UnzipFileInfo } from 'fflate'

import type { AlmanacContent, Doc, Folder, Skipped } from './types.ts'
import { isDoc, setAt } from './values.ts'

export const LIMITS = {
  record: 1024 * 1024,
  build: 100 * 1024 * 1024,
  zip: 200 * 1024 * 1024,
  unpacked: 400 * 1024 * 1024,
  entries: 100_000,
  extrasBytes: 20 * 1024 * 1024,
  extrasFiles: 1_000,
} as const

export type ReadErrorCode = 'not-zip' | 'not-json' | 'too-large' | 'no-almanac'

export class ReadError extends Error {
  readonly code: ReadErrorCode

  constructor(code: ReadErrorCode, message: string = code) {
    super(message)
    this.name = 'ReadError'
    this.code = code
  }
}

const FOLDERS: readonly Folder[] = ['people', 'clubs', 'nations']

export function safePath(path: string): string | null {
  if (path.length === 0 || path.length > 300) return null
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path) || path.includes('\\')) return null
  if (/[\u0000-\u001f\u007f-\u009f]/.test(path)) return null
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.' || seg === '..') return null
  }
  return path
}

function unsafeName(name: string): boolean {
  return name.split('/').includes('__proto__')
}

function limitFor(path: string): number | null {
  const parts = path.split('/')
  const base = parts[parts.length - 1]
  const parent = parts.length >= 2 ? parts[parts.length - 2] : ''
  if (base === 'almanac.json' && parent === 'build') return LIMITS.build
  if (base === 'manifest.json') return LIMITS.record
  if (parent !== '' && (FOLDERS as readonly string[]).includes(parent) && base.endsWith('.json')) return LIMITS.record
  if (base.endsWith('.json')) return LIMITS.build
  return null
}

export function unzip(bytes: Uint8Array): { entries: Map<string, Uint8Array>; skipped: Skipped[] } {
  if (bytes.byteLength > LIMITS.zip) throw new ReadError('too-large', 'the zip is too large')
  const entries = new Map<string, Uint8Array>()
  const skipped: Skipped[] = []
  const accepted = new Map<string, { limit: number | null; declared: number }>()
  const seen = new Set<string>()
  let count = 0
  let declaredTotal = 0
  const filter = (info: UnzipFileInfo): boolean => {
    count++
    if (count > LIMITS.entries) throw new ReadError('too-large', 'too many zip entries')
    const name = info.name
    if (name.endsWith('/') || ((info.attrs >>> 16) & 0o170000) === 0o040000) return false
    if (seen.has(name)) return false
    seen.add(name)
    if (!wanted(name)) return false
    if (safePath(name) === null || unsafeName(name)) {
      skipped.push({ path: name, reason: 'path' })
      return false
    }
    const limit = limitFor(name)
    const declared = info.originalSize
    if (limit !== null && declared > limit) {
      skipped.push({ path: name, reason: 'too-large' })
      return false
    }
    if (declared > LIMITS.unpacked || declaredTotal + declared > LIMITS.unpacked) {
      throw new ReadError('too-large', 'the unpacked zip is too large')
    }
    declaredTotal += declared
    accepted.set(name, { limit, declared })
    return true
  }
  let out: Record<string, Uint8Array>
  try {
    out = unzipSync(bytes, { filter })
  } catch (err) {
    if (err instanceof ReadError) throw err
    throw new ReadError('not-zip', 'not a zip file')
  }
  let actualTotal = 0
  for (const name of Object.keys(out)) {
    const data = out[name]
    const info = accepted.get(name)
    if (!info) continue
    actualTotal += data.byteLength
    if (actualTotal > LIMITS.unpacked) throw new ReadError('too-large', 'the unpacked zip is too large')
    if (info.limit !== null && data.byteLength > info.limit) {
      skipped.push({ path: name, reason: 'too-large' })
      continue
    }
    entries.set(name, data)
  }
  return { entries, skipped }
}

export function withoutRoot(entries: Map<string, Uint8Array>): Map<string, Uint8Array> {
  if (entries.size === 0 || entries.has('manifest.json')) return entries
  let root: string | null = null
  for (const path of entries.keys()) {
    const i = path.indexOf('/')
    if (i <= 0) return entries
    const first = path.slice(0, i)
    if (root === null) root = first
    else if (root !== first) return entries
  }
  if (root === null) return entries
  const prefix = root + '/'
  const out = new Map<string, Uint8Array>()
  for (const [path, data] of entries) out.set(path.slice(prefix.length), data)
  return out
}

export function wanted(path: string): boolean {
  const parts = path.split('/')
  if (parts.includes('.git') || parts.includes('node_modules')) return false
  if (parts.length >= 2 && parts[parts.length - 1] === 'almanac.sqlite' && parts[parts.length - 2] === 'build') return false
  return true
}

function decodeText(bytes: Uint8Array): string | null {
  try {
    const s = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s
  } catch {
    return null
  }
}

function parseJsonObject(bytes: Uint8Array): Doc | null {
  const s = decodeText(bytes)
  if (s === null) return null
  try {
    const value: unknown = JSON.parse(s)
    return isDoc(value) ? value : null
  } catch {
    return null
  }
}

function decodeBuildJson(input: Uint8Array | string): unknown {
  let s: string
  if (typeof input === 'string') {
    if (input.length > LIMITS.build) throw new ReadError('too-large', 'the built file is too large')
    s = input
  } else {
    if (input.byteLength > LIMITS.build) throw new ReadError('too-large', 'the built file is too large')
    const decoded = decodeText(input)
    if (decoded === null) throw new ReadError('not-json', 'the built file is not UTF-8')
    s = decoded
  }
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1)
  try {
    return JSON.parse(s) as unknown
  } catch {
    throw new ReadError('not-json', 'the built file is not JSON')
  }
}

function mapOf(value: Doc): Map<string, Doc> {
  const map = new Map<string, Doc>()
  for (const [id, doc] of Object.entries(value)) if (isDoc(doc)) map.set(id, doc)
  return map
}

export function readBuild(input: Uint8Array | string): AlmanacContent {
  const root = decodeBuildJson(input)
  if (!isDoc(root)) throw new ReadError('not-json', 'the built file is not an object')
  if (!isDoc(root.manifest) || !isDoc(root.people) || !isDoc(root.clubs) || !isDoc(root.nations)) {
    throw new ReadError('no-almanac', 'the JSON file is not a built almanac')
  }
  let manifest = root.manifest
  const people = mapOf(root.people)
  const clubs = mapOf(root.clubs)
  const nations = mapOf(root.nations)
  if (isDoc(root.extensions)) {
    for (const [key, app] of Object.entries(root.extensions)) {
      if (!isDoc(app)) continue
      if (isDoc(app.manifest)) {
        for (const [member, value] of Object.entries(app.manifest)) {
          manifest = setAt(manifest, ['extensions', key, member], value)
        }
      }
      for (const folder of FOLDERS) {
        const spec = app[folder]
        if (!isDoc(spec)) continue
        const map = folder === 'people' ? people : folder === 'clubs' ? clubs : nations
        for (const [member, byId] of Object.entries(spec)) {
          if (!isDoc(byId)) continue
          for (const [id, value] of Object.entries(byId)) {
            const doc = map.get(id)
            if (doc) map.set(id, setAt(doc, ['extensions', key, member], value))
          }
        }
      }
    }
  }
  return { manifest, people, clubs, nations, extras: new Map() }
}

export function readRepository(entries: Map<string, Uint8Array>): { content: AlmanacContent; skipped: Skipped[]; from: 'files' | 'build' } {
  const skipped: Skipped[] = []
  let manifestBytes: Uint8Array | null = null
  let buildBytes: Uint8Array | null = null
  const records: { folder: Folder; id: string; path: string; bytes: Uint8Array }[] = []
  const rest: { path: string; bytes: Uint8Array }[] = []
  const topJson: { path: string; bytes: Uint8Array }[] = []

  for (const [path, bytes] of entries) {
    if (safePath(path) === null) {
      skipped.push({ path, reason: 'path' })
      continue
    }
    const parts = path.split('/')
    const top = parts[0]
    if (top === 'build' || top === '.git' || top === 'node_modules') {
      if (path === 'build/almanac.json') buildBytes = bytes
      continue
    }
    if (path === 'manifest.json') {
      manifestBytes = bytes
      continue
    }
    if ((FOLDERS as readonly string[]).includes(top)) {
      if (parts.length !== 2 || !parts[1].endsWith('.json') || parts[1].length <= '.json'.length) {
        skipped.push({ path, reason: 'layout' })
        continue
      }
      records.push({ folder: top as Folder, id: parts[1].slice(0, -'.json'.length), path, bytes })
      continue
    }
    rest.push({ path, bytes })
    if (parts.length === 1 && path.endsWith('.json')) topJson.push({ path, bytes })
  }

  let manifest: Doc | null = null
  if (manifestBytes !== null) {
    if (manifestBytes.byteLength > LIMITS.record) skipped.push({ path: 'manifest.json', reason: 'too-large' })
    else {
      manifest = parseJsonObject(manifestBytes)
      if (manifest === null) skipped.push({ path: 'manifest.json', reason: 'not-json' })
    }
  }

  const collectExtras = (skipPath: string | null): Map<string, Uint8Array> => {
    const extras = new Map<string, Uint8Array>()
    let bytesTotal = 0
    for (const file of rest) {
      if (file.path === skipPath) continue
      if (extras.size >= LIMITS.extrasFiles || bytesTotal + file.bytes.byteLength > LIMITS.extrasBytes) {
        skipped.push({ path: file.path, reason: 'too-many' })
        continue
      }
      extras.set(file.path, file.bytes)
      bytesTotal += file.bytes.byteLength
    }
    return extras
  }

  if (manifest !== null) {
    const people = new Map<string, Doc>()
    const clubs = new Map<string, Doc>()
    const nations = new Map<string, Doc>()
    for (const rec of records) {
      if (rec.bytes.byteLength > LIMITS.record) {
        skipped.push({ path: rec.path, reason: 'too-large' })
        continue
      }
      const doc = parseJsonObject(rec.bytes)
      if (doc === null) {
        skipped.push({ path: rec.path, reason: 'not-json' })
        continue
      }
      const map = rec.folder === 'people' ? people : rec.folder === 'clubs' ? clubs : nations
      map.set(rec.id, doc)
    }
    const extras = collectExtras(null)
    return { content: { manifest, people, clubs, nations, extras }, skipped, from: 'files' }
  }

  const tryBuild = (bytes: Uint8Array): AlmanacContent | null => {
    try {
      return readBuild(bytes)
    } catch (err) {
      if (err instanceof ReadError && err.code === 'too-large') throw err
      return null
    }
  }
  let built: AlmanacContent | null = null
  let usedPath: string | null = null
  if (buildBytes !== null) {
    built = tryBuild(buildBytes)
    if (built) usedPath = 'build/almanac.json'
  }
  if (!built && topJson.length === 1) {
    built = tryBuild(topJson[0].bytes)
    if (built) usedPath = topJson[0].path
  }
  if (!built) throw new ReadError('no-almanac', 'no almanac found')
  const extras = collectExtras(usedPath)
  for (const [path, bytes] of extras) built.extras.set(path, bytes)
  return { content: built, skipped, from: 'build' }
}
