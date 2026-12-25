// The editor's version and build, which vite.config.ts writes into the bundle at build time and Start's footer shows. The version
// is package.json's. The build is the short commit and its date: in CI the commit GitHub names (GITHUB_SHA), read with git
// elsewhere. A checkout of another commit than GITHUB_SHA is named by its own HEAD, so the label is always the code that was built.
// The build number is the count of commits up to HEAD, 0 when unknown or in a shallow checkout.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export interface BuildInfo {
  /** package.json's version, as 0.1.0 */
  version: string
  /** the commit's first 7 hex digits, '' when neither CI nor git names one */
  commit: string
  /** the commit's date, YYYY-MM-DD, '' with no commit */
  date: string
  /** the count of commits up to HEAD, 0 when unknown or in a shallow checkout */
  build: number
}

const git = (cwd: string, ...args: string[]): string => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

/** The commit the build is made of: GITHUB_SHA in CI unless the checkout is another commit, else the checkout's HEAD. */
export function buildCommit(dir: string, env: NodeJS.ProcessEnv = process.env): string {
  const head = git(dir, 'rev-parse', 'HEAD')
  const ci = /^[0-9a-f]{40}$/.test(env.GITHUB_SHA ?? '') ? env.GITHUB_SHA! : ''
  return ci && (head === '' || head === ci) ? ci : head
}

/** the count of commits up to HEAD; 0 when the count is unknown or in a shallow checkout (whose count would be short). */
export function buildNumber(dir: string): number {
  if (git(dir, 'rev-parse', '--is-shallow-repository') !== 'false') return 0
  const count = git(dir, 'rev-list', '--count', 'HEAD')
  return /^\d+$/.test(count) ? Number(count) : 0
}

export function buildInfo(dir: string, env: NodeJS.ProcessEnv = process.env): BuildInfo {
  const { version } = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as { version: string }
  const commit = buildCommit(dir, env)
  const date = commit ? git(dir, 'show', '-s', '--format=%cs', commit) : ''
  return { version, commit: commit.slice(0, 7), date, build: buildNumber(dir) }
}

if (import.meta.main) console.log(buildNumber(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')))
