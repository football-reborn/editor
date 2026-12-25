// Small checked reads of untrusted documents and immutable edits by path, plus JSON Pointer conversion.

import type { Doc } from './types.ts'

export type Path = readonly (string | number)[]

export function isDoc(v: unknown): v is Doc {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

export function docs(v: unknown): Doc[] {
  return Array.isArray(v) ? v.filter(isDoc) : []
}

export function text(v: unknown): string | null {
  return typeof v === 'string' ? v : null
}

export function int(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) ? v : null
}

export function yearOf(v: unknown): number | null {
  const s = text(v)
  if (s === null) return null
  const m = /^(\d{4})/.exec(s)
  return m ? Number(m[1]) : null
}

function own(obj: Doc, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined
}

function defineData(obj: Doc, key: string, value: unknown): void {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true })
}

export function getAt(doc: Doc, path: Path): unknown {
  let cur: unknown = doc
  for (const seg of path) {
    if (Array.isArray(cur)) {
      if (typeof seg !== 'number' || !Number.isInteger(seg) || seg < 0 || seg >= cur.length) return undefined
      cur = cur[seg]
    } else if (isDoc(cur)) {
      if (typeof seg !== 'string') return undefined
      cur = own(cur, seg)
    } else {
      return undefined
    }
  }
  return cur
}

function nextContainer(existing: unknown, next: string | number): Doc | unknown[] {
  if (typeof next === 'number') return Array.isArray(existing) ? existing : []
  return isDoc(existing) ? existing : {}
}

function setIn(cur: Doc | unknown[], path: Path, i: number, value: unknown): Doc | unknown[] {
  const seg = path[i]
  const last = i === path.length - 1
  if (Array.isArray(cur)) {
    const idx = typeof seg === 'number' && Number.isInteger(seg) && seg >= 0 ? seg : -1
    const copy = cur.slice()
    if (last) {
      if (value === undefined) {
        if (idx >= 0 && idx < copy.length) copy.splice(idx, 1)
      } else if (idx >= 0) {
        copy[idx] = value
      }
      return copy
    }
    if (idx < 0) return copy
    const existing = cur[idx]
    if (value === undefined && !containerMatches(existing, path[i + 1])) return copy
    const child = nextContainer(existing, path[i + 1])
    copy[idx] = setIn(child, path, i + 1, value)
    return copy
  }
  const key = String(seg)
  const copy: Doc = { ...cur }
  if (last) {
    if (value === undefined) {
      if (Object.hasOwn(copy, key)) delete copy[key]
    } else {
      defineData(copy, key, value)
    }
    return copy
  }
  const existing = own(cur, key)
  if (value === undefined && !containerMatches(existing, path[i + 1])) return copy
  const child = nextContainer(existing, path[i + 1])
  defineData(copy, key, setIn(child, path, i + 1, value))
  return copy
}

function containerMatches(v: unknown, next: string | number): boolean {
  return typeof next === 'number' ? Array.isArray(v) : isDoc(v)
}

export function setAt(doc: Doc, path: Path, value: unknown): Doc {
  if (path.length === 0) return isDoc(value) ? value : doc
  return setIn(doc, path, 0, value) as Doc
}

export function pointerOf(path: Path): string {
  if (path.length === 0) return ''
  return '/' + path.map((seg) => String(seg).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')
}

export function pathOf(pointer: string, doc: Doc): Path {
  if (pointer === '') return []
  if (!pointer.startsWith('/')) return []
  const out: (string | number)[] = []
  let cur: unknown = doc
  for (const raw of pointer.slice(1).split('/')) {
    const seg = raw.replace(/~1/g, '/').replace(/~0/g, '~')
    if (Array.isArray(cur)) {
      const n = /^\d+$/.test(seg) ? Number(seg) : null
      if (n !== null) {
        out.push(n)
        cur = n >= 0 && n < cur.length ? cur[n] : undefined
      } else {
        out.push(seg)
        cur = undefined
      }
    } else {
      out.push(seg)
      cur = isDoc(cur) ? own(cur, seg) : undefined
    }
  }
  return out
}
