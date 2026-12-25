// The policy of public/_headers: its Cloudflare Pages syntax, its hosts and its no-inline rules; and the robots file.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { headersFor, parseHeaders } from '../build-tools/headers.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TEXT = fs.readFileSync(path.join(ROOT, 'public/_headers'), 'utf8')
const RULES = parseHeaders(TEXT)
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src https://api.github.com https://raw.githubusercontent.com https://www.footballreborn.com; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const SHELF_CSP = "default-src 'none'; script-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors https://play.footballreborn.com"

test('public/_headers follows the Cloudflare Pages syntax', () => {
  for (const raw of TEXT.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    if (/^[ \t]/.test(raw)) assert.match(raw, /^[ \t]+(?:[A-Za-z0-9-]+: \S.*|! [A-Za-z0-9-]+)$/, raw)
    else assert.match(raw, /^\/\S*$/, raw)
  }
  assert.ok(RULES.some((r) => r.pattern === '/*'))
  assert.ok(RULES.some((r) => r.pattern === '/assets/*'))
  assert.deepEqual(RULES.find((r) => r.pattern === '/shelf')?.detach, ['Content-Security-Policy'])
  assert.deepEqual(RULES.find((r) => r.pattern === '/shelf.html')?.detach, ['Content-Security-Policy'])
  assert.throws(() => parseHeaders('Content-Security-Policy: default-src \'none\''))
  assert.throws(() => parseHeaders('/*\n  ! Bad Name'))
})

test('the policy allows only its own hosts and its two GitHub origins', () => {
  const headers = headersFor(RULES, '/')
  const csp = headers['Content-Security-Policy']
  assert.equal(csp, PAGE_CSP)
  const directives = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name!, values]))
  assert.deepEqual(directives.get('default-src'), ["'none'"])
  assert.deepEqual(directives.get('script-src'), ["'self'"])
  assert.deepEqual(directives.get('style-src'), ["'self'"])
  assert.deepEqual(directives.get('img-src'), ["'self'", 'data:'])
  assert.deepEqual(directives.get('font-src'), ["'self'"])
  assert.deepEqual(directives.get('connect-src'), ['https://api.github.com', 'https://raw.githubusercontent.com', 'https://www.footballreborn.com'])
  assert.deepEqual(directives.get('worker-src'), ["'self'"])
  assert.deepEqual(directives.get('manifest-src'), ["'self'"])
  assert.deepEqual(directives.get('base-uri'), ["'none'"])
  assert.deepEqual(directives.get('form-action'), ["'none'"])
  assert.deepEqual(directives.get('frame-ancestors'), ["'none'"])
  assert.equal(/'unsafe-inline'|'unsafe-eval'/.test(csp), false)
})

test('the other headers and the assets cache', () => {
  const page = headersFor(RULES, '/')
  assert.equal(page['X-Content-Type-Options'], 'nosniff')
  assert.equal(page['Referrer-Policy'], 'no-referrer')
  assert.equal(page['Cross-Origin-Opener-Policy'], 'same-origin-allow-popups')
  assert.equal(page['Permissions-Policy'], 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  assert.equal(page['Cache-Control'], undefined)
  const asset = headersFor(RULES, '/assets/index-abc123.js')
  assert.equal(asset['Cache-Control'], 'public, max-age=31536000, immutable')
  assert.equal(asset['Content-Security-Policy'], page['Content-Security-Policy'])
})

test('/shelf and /shelf.html get exactly the shelf policy with one frame-ancestors', () => {
  for (const pathname of ['/shelf', '/shelf.html']) {
    const headers = headersFor(RULES, pathname)
    assert.equal(headers['Content-Security-Policy'], SHELF_CSP, pathname)
    const csp = headers['Content-Security-Policy']!
    assert.equal(csp.match(/frame-ancestors/g)?.length, 1, pathname)
    assert.equal(csp.includes("frame-ancestors 'none'"), false, pathname)
    assert.equal(headers['X-Content-Type-Options'], 'nosniff', pathname)
    assert.equal(headers['Referrer-Policy'], 'no-referrer', pathname)
  }
})

test('every other path keeps frame-ancestors none', () => {
  for (const pathname of ['/', '/index.html', '/licences', '/shelf/', '/shelfx', '/assets/shelf-abc.js']) {
    const csp = headersFor(RULES, pathname)['Content-Security-Policy']!
    assert.equal(csp, PAGE_CSP, pathname)
    assert.equal(csp.match(/frame-ancestors/g)?.length, 1, pathname)
    assert.ok(csp.includes("frame-ancestors 'none'"), pathname)
  }
})

test('matching rules join headers unless a detach line removes them first', () => {
  const rules = parseHeaders(`
/*
  X-Test: one
  X-Keep: yes
  X-Drop: gone
/a*
  x-test: two
  X-Other: a
  ! X-Drop
/a/b
  ! X-Test
  X-Test: three
  X-Other: b
  ! x-keep
`)
  assert.deepEqual(headersFor(rules, '/other'), { 'X-Test': 'one', 'X-Keep': 'yes', 'X-Drop': 'gone' })
  assert.deepEqual(headersFor(rules, '/a'), { 'X-Test': 'one, two', 'X-Keep': 'yes', 'X-Other': 'a' })
  assert.deepEqual(headersFor(rules, '/a/b'), { 'X-Test': 'three', 'X-Other': 'a, b' })
})

test('public/robots.txt allows all', () => {
  const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8')
  assert.match(robots, /^User-agent: \*$/m)
  assert.match(robots, /^Allow: \/$/m)
})
