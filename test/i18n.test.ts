// The English catalogue: every key the editor names in t() exists, every key of en.ts is used, and t's formats work.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

import { en } from '../src/i18n/en.ts'
import { formatCount, formatDate, formatDateTime, formatFixed, hasCopy, t } from '../src/i18n/t.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const KEYS = new Set(Object.keys(en))

const parse = (rel: string) => ts.createSourceFile(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'), ts.ScriptTarget.Latest, true,
  rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
const walk = (node: ts.Node, visit: (n: ts.Node) => void): void => { visit(node); node.forEachChild((c) => walk(c, visit)) }
const files = (dir: string): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [])
const SOURCE = files('src')

test('every t() key used in src exists and every key of en.ts is used', () => {
  const used = new Set<string>()
  const prefixes = new Set<string>()
  const missing: string[] = []
  const use = (key: string) => {
    if (!KEYS.has(key)) missing.push(key)
    used.add(key)
    if (KEYS.has(`${key}.one`) || KEYS.has(`${key}.other`)) {
      used.add(`${key}.one`)
      used.add(`${key}.other`)
    }
  }
  for (const rel of SOURCE) {
    walk(parse(rel), (n) => {
      if (!ts.isCallExpression(n) || n.expression.getText() !== 't' || n.arguments.length === 0) return
      const arg = ts.isAsExpression(n.arguments[0]) ? n.arguments[0].expression : n.arguments[0]
      if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) use(arg.text)
      else if (ts.isTemplateExpression(arg)) {
        const head = arg.head.text
        const hits = [...KEYS].filter((k) => k.startsWith(head))
        if (hits.length === 0) missing.push(`${head}…`)
        for (const k of hits) used.add(k)
        prefixes.add(head)
      } else if (ts.isConditionalExpression(arg)) {
        for (const side of [arg.whenTrue, arg.whenFalse]) if (ts.isStringLiteral(side)) use(side.text)
      }
    })
  }
  assert.deepEqual([...new Set(missing)], [])
  const unused = [...KEYS].filter((k) => !used.has(k) && ![...prefixes].some((p) => k.startsWith(p)))
  assert.deepEqual(unused, [])
})

test('t fills each {name} and hasCopy names the catalogue', () => {
  assert.equal(t('app.back'), 'Back')
  assert.equal(t('start.version', { version: '0.1.0', commit: 'abc1234', date: '2026-01-02' }), 'Version 0.1.0 · Build abc1234, 2026-01-02')
  assert.equal(t('start.version-only', { version: '0.1.0' }), 'Version 0.1.0')
  assert.equal(hasCopy('app.back'), true)
  assert.equal(hasCopy('no.such.key'), false)
  assert.throws(() => t('no.such.key' as never))
})

test('formatCount, formatFixed and the date formats', () => {
  assert.equal(formatCount(1234567), '1,234,567')
  assert.equal(formatCount(12), '12')
  assert.equal(formatFixed(1.2345, 2), '1.23')
  assert.equal(formatDate(new Date('2026-01-02T03:04:05Z')).includes('2026'), true)
  assert.equal(formatDateTime(new Date('2026-01-02T03:04:05Z')).includes('2026'), true)
})

test('every code an import can give has its own copy', () => {
  const codes = [
    'not-zip', 'not-json', 'too-large', 'no-almanac', 'offline', 'limit', 'no-release', 'no-build', 'failed',
    'crashed', 'full', 'exists', 'gone',
  ]
  for (const code of codes) assert.equal(hasCopy(`import.error.${code}`), true, code)
})
