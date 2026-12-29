// GitHub almanac discovery and download: search, latest release, commit and the built file as a limited stream.

import { LIMITS } from './read.ts'
import { int, isDoc, text } from './values.ts'

export const OFFICIAL = 'football-reborn/made-up-legends'
export const TOPIC = 'open-football-almanac'

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/
const SEARCH_URL = `https://api.github.com/search/repositories?q=topic:${TOPIC}&sort=stars&order=desc&per_page=50`
const ACCEPT_JSON = 'application/vnd.github+json'
const ACCEPT_SHA = 'application/vnd.github.sha'

export type GitHubErrorCode = 'offline' | 'limit' | 'no-release' | 'no-build' | 'too-large' | 'failed'

export class GitHubError extends Error {
  readonly code: GitHubErrorCode

  constructor(code: GitHubErrorCode, message: string = code) {
    super(message)
    this.name = 'GitHubError'
    this.code = code
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface RepoInfo {
  repo: string
  description: string
  stars: number
}

/** The bytes read so far. GitHub declares the compressed length, so a total would not compare with them. */
export type OnBytes = (received: number) => void

export interface GitHub {
  search(): Promise<RepoInfo[]>
  /** Whether a repository is published but out of the game's list: it has a release and lacks the topic. */
  unlisted(repo: string): Promise<boolean>
  download(repo: string, onBytes?: OnBytes): Promise<{ bytes: Uint8Array; version: string | null }>
}

function validRepo(repo: string): boolean {
  return REPO.test(repo) && !repo.includes('..')
}

function isOk(res: Response): boolean {
  return typeof res.ok === 'boolean' ? res.ok : res.status >= 200 && res.status < 300
}

function isLimit(res: Response): boolean {
  return res.status === 403 || res.status === 429
}

function statusError(res: Response): GitHubError {
  if (isLimit(res)) return new GitHubError('limit', 'GitHub rate limit reached')
  return new GitHubError('failed', `GitHub answered ${res.status}`)
}

export function createGitHub(fetch: FetchLike = globalThis.fetch): GitHub {
  async function request(url: string, init?: RequestInit): Promise<Response> {
    try {
      return await fetch(url, init)
    } catch {
      throw new GitHubError('offline', 'the network is unavailable')
    }
  }

  async function readJson(res: Response): Promise<unknown> {
    try {
      return await res.json()
    } catch {
      throw new GitHubError('failed', 'GitHub sent invalid JSON')
    }
  }

  async function readLimited(res: Response, onBytes?: OnBytes): Promise<Uint8Array> {
    const body = res.body
    if (!body || typeof body.getReader !== 'function') {
      let buf: ArrayBuffer
      try {
        buf = await res.arrayBuffer()
      } catch {
        throw new GitHubError('failed', 'could not read the built file')
      }
      const bytes = new Uint8Array(buf)
      if (bytes.byteLength > LIMITS.build) throw new GitHubError('too-large', 'the built file is too large')
      onBytes?.(bytes.byteLength)
      return bytes
    }
    const reader = body.getReader()
    const chunks: Uint8Array[] = []
    let received = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        received += value.byteLength
        if (received > LIMITS.build) {
          try {
            await reader.cancel()
          } catch {
            // The stream was already closed.
          }
          throw new GitHubError('too-large', 'the built file is too large')
        }
        chunks.push(value)
        onBytes?.(received)
      }
    } catch (err) {
      if (err instanceof GitHubError) throw err
      throw new GitHubError('failed', 'could not read the built file')
    }
    const bytes = new Uint8Array(received)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return bytes
  }

  async function unlisted(repo: string): Promise<boolean> {
    if (!validRepo(repo)) return false
    const init: RequestInit = { headers: { Accept: ACCEPT_JSON }, cache: 'no-store' }
    // GitHub repeats a public answer for a minute to everyone who asks at the same address, so each reading has its own
    const now = `?t=${Date.now()}`
    const repoRes = await request(`https://api.github.com/repos/${repo}${now}`, init)
    if (repoRes.status === 404) return false
    if (!isOk(repoRes)) throw statusError(repoRes)
    const data = await readJson(repoRes)
    if (!isDoc(data) || !Array.isArray(data.topics) || data.topics.includes(TOPIC)) return false
    const releaseRes = await request(`https://api.github.com/repos/${repo}/releases/latest${now}`, init)
    if (releaseRes.status === 404) return false
    if (!isOk(releaseRes)) throw statusError(releaseRes)
    return true
  }

  /** The built file at a commit or branch. */
  async function build(repo: string, ref: string, onBytes?: OnBytes): Promise<Uint8Array> {
    const res = await request(`https://raw.githubusercontent.com/${repo}/${ref}/build/almanac.json`)
    if (res.status === 404) throw new GitHubError('no-build', 'the repository has no built file')
    if (!isOk(res)) throw statusError(res)
    return readLimited(res, onBytes)
  }

  /** The latest release's version and commit, or null when the API's hourly limit for this connection is used up. */
  async function latest(repo: string): Promise<{ version: string; commit: string } | null> {
    const releaseRes = await request(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: ACCEPT_JSON },
    })
    if (releaseRes.status === 404) throw new GitHubError('no-release', 'the repository has no release')
    if (isLimit(releaseRes)) return null
    if (!isOk(releaseRes)) throw statusError(releaseRes)
    const release = await readJson(releaseRes)
    if (!isDoc(release)) throw new GitHubError('failed', 'GitHub sent an unexpected release')
    const tag = text(release.tag_name)
    if (release.draft === true || release.prerelease === true || tag === null || tag.trim() === '') {
      throw new GitHubError('no-release', 'the latest release is not published')
    }
    const releaseName = text(release.name)
    const version = releaseName !== null && releaseName.trim() !== '' ? releaseName.trim() : tag

    const commitRes = await request(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(tag)}`, {
      headers: { Accept: ACCEPT_SHA },
    })
    if (isLimit(commitRes)) return null
    if (!isOk(commitRes)) throw statusError(commitRes)
    let commitText: string
    try {
      commitText = await commitRes.text()
    } catch {
      throw new GitHubError('failed', 'could not read the commit')
    }
    const commit = commitText.trim()
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new GitHubError('failed', 'GitHub sent an unexpected commit')
    return { version, commit }
  }

  return {
    unlisted,
    async search() {
      const res = await request(SEARCH_URL, { headers: { Accept: ACCEPT_JSON } })
      if (!isOk(res)) throw statusError(res)
      const data = await readJson(res)
      if (!isDoc(data) || !Array.isArray(data.items)) throw new GitHubError('failed', 'GitHub sent an unexpected answer')
      let official: RepoInfo | null = null
      const repos: RepoInfo[] = []
      const seen = new Set<string>()
      for (const item of data.items) {
        if (!isDoc(item)) continue
        const repo = text(item.full_name)
        if (repo === null || !validRepo(repo) || seen.has(repo)) continue
        seen.add(repo)
        const info: RepoInfo = {
          repo,
          description: text(item.description) ?? '',
          stars: int(item.stargazers_count) ?? 0,
        }
        if (repo === OFFICIAL) official = info
        else repos.push(info)
      }
      return [official ?? { repo: OFFICIAL, description: '', stars: 0 }, ...repos]
    },

    async download(repo, onBytes) {
      if (!validRepo(repo)) throw new GitHubError('failed', 'invalid repository name')
      const release = await latest(repo)
      // without the API: the main branch's built file, whose address has no hourly limit
      const bytes = await build(repo, release?.commit ?? 'HEAD', onBytes)
      return { bytes, version: release?.version ?? null }
    },
  }
}
