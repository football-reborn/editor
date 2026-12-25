// Loads the JSON Schema files of schemas/ and checks a value against them. The validator reads the schemas themselves,
// so the files a reader sees are the rules the validator applies. It interprets the part of JSON Schema 2020-12 the files
// use: $ref, type, properties, required, additionalProperties, propertyNames, enum, pattern, minLength, maxLength,
// minimum, maximum, items, minItems, maxItems and uniqueItems. Four keywords of its own: `x-code`, the refusal code a
// violation reports; `x-fallback`, how a reader of an older 1.x reads a value of a list it does not know; `x-check`, a
// check a pattern cannot express (a season's second year, a day of the calendar); and `x-since`, the minor version that
// added a field.
import built from '../schemas/built.schema.json' with { type: 'json' }
import club from '../schemas/club.schema.json' with { type: 'json' }
import common from '../schemas/common.schema.json' with { type: 'json' }
import manifest from '../schemas/manifest.schema.json' with { type: 'json' }
import nation from '../schemas/nation.schema.json' with { type: 'json' }
import person from '../schemas/person.schema.json' with { type: 'json' }

export type Schema = Record<string, any>
export type FileKind = 'manifest' | 'person' | 'club' | 'nation' | 'built'

const FILES: Record<FileKind, string> = {
  manifest: 'manifest.schema.json', person: 'person.schema.json', club: 'club.schema.json', nation: 'nation.schema.json', built: 'built.schema.json',
}
const SCHEMAS: Record<string, Schema> = {
  'built.schema.json': built,
  'club.schema.json': club,
  'common.schema.json': common,
  'manifest.schema.json': manifest,
  'nation.schema.json': nation,
  'person.schema.json': person,
}

function load(file: string): Schema {
  const schema = SCHEMAS[file]
  if (!schema) throw new Error(`no schema file ${file}`)
  return schema
}

/** A schema node with the file it sits in, so the $refs inside it resolve. */
export interface Node { file: string; schema: Schema }
export const rootOf = (kind: FileKind): Node => ({ file: FILES[kind], schema: load(FILES[kind]) })

/** Each schema node resolved once: a large almanac asks for the same few nodes a million times. */
const resolved = new WeakMap<Schema, Node>()

/** The node a `$ref` points at: `other.schema.json#/$defs/x`, `#/$defs/x` or a whole file. */
export function resolve(node: Node): Node {
  const cached = resolved.get(node.schema)
  if (cached) return cached
  let current = node
  for (let guard = 0; typeof current.schema.$ref === 'string' && guard < 20; guard++) {
    const [filePart, pointer = ''] = (current.schema.$ref as string).split('#')
    const file = filePart || current.file
    let target: Schema = load(file)
    for (const key of pointer.split('/').filter(Boolean)) target = target[key]
    if (!target) throw new Error(`unresolved $ref ${String(current.schema.$ref)} in ${current.file}`)
    // A referencing node's own keywords (a description, an x-code) stay beside the target's.
    const { $ref: _ref, ...siblings } = current.schema
    current = { file, schema: { ...target, ...siblings, ...(siblings['x-code'] ? {} : target['x-code'] ? { 'x-code': target['x-code'] } : {}) } }
  }
  resolved.set(node.schema, current)
  return current
}

/** A node's child under a property, an array item or an object's other keys; null when the schema says nothing of it. */
export function child(node: Node, key: string | number): Node | null {
  const parent = resolve(node)
  const s = parent.schema
  if (typeof key === 'number') return s.items ? { file: parent.file, schema: s.items } : null
  if (s.properties && Object.hasOwn(s.properties, key)) return { file: parent.file, schema: s.properties[key] }
  if (s.additionalProperties && typeof s.additionalProperties === 'object') return { file: parent.file, schema: s.additionalProperties }
  return null
}

/** The keys of an object node in the order the schema lists them. */
export function keyOrder(node: Node): string[] {
  const s = resolve(node).schema
  return s.properties ? Object.keys(s.properties) : []
}

export interface Violation { code: string; pointer: string; message: string; tolerated?: boolean; since?: string }
export interface CheckOptions {
  /** The almanac declares a newer minor than this validator knows: unknown fields and list values are notes, not refusals. */
  newerMinor: boolean
  /** The minor version the almanac declares, or undefined when its manifest's version cannot be read. */
  minor?: number
}

/** Checks a pattern cannot express, named by a schema's `x-check`: each returns what is wrong, or null. */
const VALUE_CHECKS: Record<string, (v: string) => string | null> = {
  /** 1998/99: the second year follows the first. */
  season: (v) => {
    if (v.length === 4) return null
    const first = Number(v.slice(0, 4)), second = Number(v.slice(5))
    return second === (first + 1) % 100 ? null : `${v}: the second year of a season follows the first, as in ${first}/${String((first + 1) % 100).padStart(2, '0')}`
  },
  /** 1990-02-30 matches the pattern and is no day of the calendar. */
  calendar: (v) => {
    if (v.length < 10) return null
    const [y, m, d] = v.split('-').map(Number)
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
    return d <= days ? null : `${v} is not a day of the calendar`
  },
}

const typeOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v)
const matchesType = (v: unknown, t: string) => typeOf(v) === t || (t === 'number' && typeof v === 'number' && Number.isFinite(v))
const show = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v.length > 60 ? `${v.slice(0, 57)}...` : v) : JSON.stringify(v))
const esc = (key: string | number) => String(key).replace(/~/g, '~0').replace(/\//g, '~1')
/** The minor number of a `1.y` version string, or null when it is not one. */
export const minorOf = (version: unknown): number | null => {
  const m = typeof version === 'string' ? /^[0-9]+\.([0-9]+)$/.exec(version) : null
  return m ? Number(m[1]) : null
}

/** Every violation of `value` against the node; `pointer` is the JSON Pointer of `value` inside its file. */
export function check(value: unknown, node: Node, options: CheckOptions, pointer = ''): Violation[] {
  const out: Violation[] = []
  const resolvedNode = resolve(node)
  const { schema: s } = resolvedNode
  const code = (fallback: string) => (s['x-code'] as string | undefined) ?? fallback
  const fail = (c: string, message: string, tolerated = false) => out.push({ code: c, pointer, message, ...(tolerated ? { tolerated } : {}) })

  if (typeof s.type === 'string' && !matchesType(value, s.type)) {
    fail('type', `is ${typeOf(value)}, expected ${s.type}`)
    return out
  }
  if (Array.isArray(s.enum) && !s.enum.includes(value)) {
    // A list value a newer minor may have added reads as the schema's fallback; in an almanac of a known version it is refused.
    const tolerated = options.newerMinor && typeof s['x-fallback'] === 'string'
    fail(code('enum'), `${show(value)} is not one of the values the format lists${tolerated ? `; read as: ${s['x-fallback']}` : ''}`, tolerated)
  }
  if (typeof value === 'string') {
    if (typeof s.minLength === 'number' && value.length < s.minLength) fail('missing-field', 'is empty')
    if (typeof s.maxLength === 'number' && value.length > s.maxLength) fail(code('too-long'), `is ${value.length} characters long, at most ${s.maxLength}`)
    if (typeof s.pattern === 'string' && !new RegExp(s.pattern, 'u').test(value)) fail(code('type'), `${show(value)} is not written as the format asks`)
    else if (typeof s['x-check'] === 'string') {
      const problem = VALUE_CHECKS[s['x-check'] as string]?.(value)
      if (problem) fail(code('type'), problem)
    }
  }
  if (typeof value === 'number') {
    if (typeof s.minimum === 'number' && value < s.minimum) fail(code('type'), `${value} is below ${s.minimum}`)
    if (typeof s.maximum === 'number' && value > s.maximum) fail(code('type'), `${value} is above ${s.maximum}`)
  }
  if (Array.isArray(value)) {
    if (typeof s.minItems === 'number' && value.length < s.minItems) fail(code('type'), `holds ${value.length} items, at least ${s.minItems}`)
    if (typeof s.maxItems === 'number' && value.length > s.maxItems) fail('too-long', `holds ${value.length} items, at most ${s.maxItems}`)
    if (s.uniqueItems) {
      const seen = new Set<string>()
      for (const item of value) {
        const key = JSON.stringify(item)
        if (seen.has(key)) fail(code('duplicate'), `repeats ${show(item)}`)
        seen.add(key)
      }
    }
    if (s.items) value.forEach((item, i) => out.push(...check(item, { file: resolvedNode.file, schema: s.items }, options, `${pointer}/${i}`)))
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const doc = value as Record<string, unknown>
    for (const key of Array.isArray(s.required) ? s.required : []) {
      if (!Object.hasOwn(doc, key)) out.push({ code: 'missing-field', pointer: `${pointer}/${esc(key)}`, message: 'is required' })
    }
    for (const [key, v] of Object.entries(doc)) {
      const at = `${pointer}/${esc(key)}`
      if (s.propertyNames) out.push(...check(key, { file: resolvedNode.file, schema: s.propertyNames }, options, at))
      if (s.properties && Object.hasOwn(s.properties, key)) {
        const property = { file: resolvedNode.file, schema: s.properties[key] }
        const since = resolve(property).schema['x-since']
        const sinceMinor = minorOf(since)
        if (typeof since === 'string' && sinceMinor !== null && options.minor !== undefined && sinceMinor > options.minor) {
          out.push({
            code: 'unknown-field',
            pointer: at,
            message: `came with version ${since} of the format: set formatVersion to "${since}" in manifest.json`,
            since,
          })
        }
        out.push(...check(v, property, options, at))
      } else if (s.additionalProperties === false) {
        out.push({ code: 'unknown-field', pointer: at, message: options.newerMinor ? 'is not in this validator\'s version of the format; skipped' : 'is not a field of the format: keep it under extensions', ...(options.newerMinor ? { tolerated: true } : {}) })
      } else if (s.additionalProperties && typeof s.additionalProperties === 'object') {
        out.push(...check(v, { file: resolvedNode.file, schema: s.additionalProperties }, options, at))
      }
    }
  }
  return out
}

/** The enumeration a schema node lists, read through its $refs: the format's lists are read from the schemas. */
export function listOf(kind: FileKind, ...keys: (string | number)[]): string[] {
  let node: Node | null = rootOf(kind)
  for (const key of keys) {
    const parent = resolve(node!)
    const s: Schema = parent.schema
    node = typeof key === 'string' && s.$defs && key in s.$defs ? { file: parent.file, schema: s.$defs[key] } : child(node!, key)
    if (!node) throw new Error(`no schema node at ${keys.join('.')}`)
  }
  const s = resolve(node!).schema
  if (Array.isArray(s.enum)) return s.enum
  if (s.properties) return Object.keys(s.properties)
  throw new Error(`the node at ${keys.join('.')} lists nothing`)
}
