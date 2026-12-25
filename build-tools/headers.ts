// The preview server's policy: it sends the headers public/_headers names (Cloudflare Pages syntax) and serves /licences as the
// build's hosts do, so the editor's tests run under the real Content-Security-Policy.
import fs from 'node:fs'
import path from 'node:path'

import type { Plugin } from 'vite'

export interface HeaderRule {
  pattern: string
  headers: [string, string][]
}

/** The rules of a Cloudflare Pages `_headers` file: a path line, then its indented `Name: value` lines. */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = []
  let current: HeaderRule | null = null
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    if (/^[ \t]/.test(raw)) {
      if (!current) throw new Error('_headers: a header line before any path')
      const colon = raw.indexOf(':')
      if (colon < 1) throw new Error(`_headers: invalid header line: ${raw.trim()}`)
      const name = raw.slice(0, colon).trim()
      const value = raw.slice(colon + 1).trim()
      if (name === '' || value === '') throw new Error(`_headers: invalid header line: ${raw.trim()}`)
      current.headers.push([name, value])
    } else {
      const pattern = raw.trim()
      if (!pattern.startsWith('/')) throw new Error(`_headers: invalid path: ${pattern}`)
      current = { pattern, headers: [] }
      rules.push(current)
    }
  }
  return rules
}

const patternRegex = (pattern: string): RegExp =>
  new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`)

/** Every matching rule's headers, later rules overriding earlier ones. */
export function headersFor(rules: readonly HeaderRule[], pathname: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const rule of rules) {
    if (!patternRegex(rule.pattern).test(pathname)) continue
    for (const [name, value] of rule.headers) out[name] = value
  }
  return out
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
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?')[0]
        if (pathname !== '/licences' && pathname !== '/licences.html') {
          next()
          return
        }
        const file = path.join(distDir, 'licences.html')
        if (!fs.existsSync(file)) {
          next()
          return
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(fs.readFileSync(file))
      })
    },
  }
}
