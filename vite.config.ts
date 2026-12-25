// The editor's dev server: HOST and PORT from the scripts, never every interface; the worker as an ES module. The build emits the
// Licences page at /licences.html with its stylesheet; every build fails on a font or script origin other than its own
// (build-tools/origins.ts); no page the build emits carries a comment (build-tools/public-pages.ts). The preview server sends the
// headers of public/_headers and serves /licences (build-tools/headers.ts), so the tests run under the real policy.
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

import { buildInfo } from './build-tools/build-info.ts'
import { headers } from './build-tools/headers.ts'
import { dependencyClosure, fontLicences, licencesCss, licencesHtml, packageLicence, packageOfModule } from './build-tools/licences.ts'
import { foreignLoads } from './build-tools/origins.ts'
import { withoutComments } from './build-tools/public-pages.ts'

const host = process.env.HOST ?? '127.0.0.1'
if (host === '0.0.0.0' || host === '::') throw new Error('vite.config.ts: HOST may not be every interface')
const port = Number(process.env.PORT ?? 2141)

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const FONTS_DIR = path.join(ROOT, 'src/styles/fonts')
const BUILD_TOOLS = ['tailwindcss', 'vite']

/** every page the build emits leaves its comments behind (build-tools/public-pages.ts). Runs before ownOrigins. */
function pagesWithoutComments(): Plugin {
  return {
    name: 'fr-pages-without-comments',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type !== 'asset' || !f.fileName.endsWith('.html')) continue
        f.source = await withoutComments(typeof f.source === 'string' ? f.source : Buffer.from(f.source).toString('utf8'), f.fileName)
      }
    },
  }
}

/** the build fails when a page or stylesheet it emits loads a font or script from another origin than its own. Runs after every
 * other plugin's generateBundle, so the emitted pages are checked too. */
function ownOrigins(): Plugin {
  return {
    name: 'fr-own-origins',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const found = Object.values(bundle).filter((f) => f.type === 'asset' && /\.(html|css)$/.test(f.fileName))
        .flatMap((f) => f.type === 'asset' ? foreignLoads(f.fileName, typeof f.source === 'string' ? f.source : Buffer.from(f.source).toString('utf8')) : [])
      if (found.length) this.error(`the build loads from another origin than its own:\n${found.join('\n')}`)
    },
  }
}

/** /licences.html, the licences of the bundled fonts and npm packages, with its stylesheet /licences.css. The build lists the
 * packages its bundles hold, Vite's when its helpers are in, and Tailwind CSS, which writes the stylesheet. The dev server lists
 * the editor's dependencies and theirs with the two build tools. */
const packagesOf = (names: Iterable<string>) =>
  [...new Set(names)].sort().map((n) => packageLicence(n, ROOT)).filter((p) => p !== null)
const licencePage = (names: Iterable<string>): string => licencesHtml(fontLicences(FONTS_DIR), packagesOf(names))
function licencesPage(): Plugin {
  return {
    name: 'fr-licences-page',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?')[0]
        if (pathname === '/licences' || pathname === '/licences.html') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(licencePage([...dependencyClosure(ROOT), ...BUILD_TOOLS]))
          return
        }
        if (pathname === '/licences.css') {
          res.setHeader('Content-Type', 'text/css; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(licencesCss(null))
          return
        }
        next()
      })
    },
    generateBundle(_options, bundle) {
      const names = new Set<string>(['tailwindcss'])
      for (const f of Object.values(bundle)) {
        if (f.type !== 'chunk') continue
        for (const id of f.moduleIds) {
          const p = packageOfModule(id)
          if (p) names.add(p)
          else if (id.startsWith('\0vite/')) names.add('vite')
        }
      }
      const asset = (re: RegExp) => Object.values(bundle).find((f) => f.type === 'asset' && re.test(f.fileName))?.fileName
      const sans = asset(/saira-latin-standard-normal-[^/]*\.woff2$/), mono = asset(/ibm-plex-mono-latin-500-normal-[^/]*\.woff2$/)
      const faces = sans && mono ? { sans: `/${sans}`, mono: `/${mono}` } : null
      this.emitFile({ type: 'asset', fileName: 'licences.html', source: licencePage(names) })
      this.emitFile({ type: 'asset', fileName: 'licences.css', source: licencesCss(faces) })
    },
  }
}

const BUILD = buildInfo(ROOT)

export default defineConfig({
  plugins: [react(), tailwindcss(), licencesPage(), headers(), pagesWithoutComments(), ownOrigins()],
  // the version and build Start's footer shows.
  define: {
    __GAME_VERSION__: JSON.stringify(BUILD.version),
    __GAME_BUILD__: JSON.stringify({ commit: BUILD.commit, date: BUILD.date, build: BUILD.build }),
  },
  server: { host, port, strictPort: true, allowedHosts: [host] },
  preview: { host, port, strictPort: true, allowedHosts: [host] },
  worker: { format: 'es' },
  // no file is written into the page as data:, which the policy refuses for fonts
  build: { assetsInlineLimit: 0, rollupOptions: { input: { main: 'index.html', shelf: 'shelf.html' } } },
})
