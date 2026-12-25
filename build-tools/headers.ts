// The preview server's policy: it sends the headers public/_headers names (Cloudflare Pages syntax) and serves /licences and
// /shelf from the build's pages, so the editor's tests run under the real Content-Security-Policy.
import fs from 'node:fs'
import path from 'node:path'

import type { Plugin } from 'vite'

export interface HeaderRule {
  pattern: string
  detach: string[]
  headers: [string, string][]
}

/** The rules of a Cloudflare Pages `_headers` file: a path line, then its indented `Name: value` or `! Name` lines. */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = []
  let current: HeaderRule | null = null
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    if (/^[ \t]/.test(raw)) {
      if (!current) throw new Error('_headers: a header line before any path')
      const trimmed = raw.trim()
      if (trimmed.startsWith('!')) {
        const name = trimmed.slice(1).trim()
        if (!/^[A-Za-z0-9-]+$/.test(name)) throw new Error(`_headers: invalid detach line: ${trimmed}`)
        current.detach.push(name)
        continue
      }
      const colon = raw.indexOf(':')
      if (colon < 1) throw new Error(`_headers: invalid header line: ${trimmed}`)
      const name = raw.slice(0, colon).trim()
      const value = raw.slice(colon + 1).trim()
      if (name === '' || value === '') throw new Error(`_headers: invalid header line: ${trimmed}`)
      current.headers.push([name, value])
    } else {
      const pattern = raw.trim()
      if (!pattern.startsWith('/')) throw new Error(`_headers: invalid path: ${pattern}`)
      current = { pattern, detach: [], headers: [] }
      rules.push(current)
    }
  }
  return rules
}

const patternRegex = (pattern: string): RegExp =>
  new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`)

/** Every matching rule's headers in file order: detach first, then set or join with `, `, ignoring case. */
export function headersFor(rules: readonly HeaderRule[], pathname: string): Record<string, string> {
  const out: Record<string, string> = {}
  const keys = new Map<string, string>()
  for (const rule of rules) {
    if (!patternRegex(rule.pattern).test(pathname)) continue
    for (const name of rule.detach) {
      const lower = name.toLowerCase()
      const key = keys.get(lower)
      if (key === undefined) continue
      delete out[key]
      keys.delete(lower)
    }
    for (const [name, value] of rule.headers) {
      const lower = name.toLowerCase()
      const key = keys.get(lower)
      if (key === undefined) {
        out[name] = value
        keys.set(lower, name)
      } else {
        out[key] = `${out[key]}, ${value}`
      }
    }
  }
  return out
}

function pageServer(
  distDir: string,
  paths: readonly string[],
  file: string,
): (req: { url?: string }, res: { setHeader(name: string, value: string): void; end(body: Buffer): void }, next: () => void) => void {
  const target = path.join(distDir, file)
  return (req, res, next) => {
    const pathname = (req.url ?? '/').split('?')[0]
    if (!paths.includes(pathname ?? '')) {
      next()
      return
    }
    if (!fs.existsSync(target)) {
      next()
      return
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache')
    res.end(fs.readFileSync(target))
  }
}

export function headers(): Plugin {
  return {
    name: 'fr-headers',
    configurePreviewServer(server) {
      const root = server.config.root
      const publicFile = path.join(root, 'public/_headers')
      const distDir = path.resolve(root, server.config.build.outDir)
      const distFile = path.join(distDir, '_headers')
      const text = fs.existsSync(publicFile)
        ? fs.readFileSync(publicFile, 'utf8')
        : fs.existsSync(distFile) ? fs.readFileSync(distFile, 'utf8') : ''
      const rules = parseHeaders(text)
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?')[0] ?? '/'
        let decoded = pathname
        try {
          decoded = decodeURIComponent(pathname)
        } catch {
          // keep the raw path
        }
        for (const [name, value] of Object.entries(headersFor(rules, decoded))) res.setHeader(name, value)
        next()
      })
      server.middlewares.use(pageServer(distDir, ['/licences', '/licences.html'], 'licences.html'))
      server.middlewares.use(pageServer(distDir, ['/shelf', '/shelf.html'], 'shelf.html'))
    },
  }
}
