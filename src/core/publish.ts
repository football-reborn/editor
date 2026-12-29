// Publishing a DNA bank to GitHub over an injected fetch: the repositories the app can push to, the next release tag, and
// the commit-and-release steps with their errors, rate-limit retry and tree batching. No DOM or browser storage is touched.
import type { FetchLike } from './github.ts'
import { int, isDoc, text } from './values.ts'

export const API = 'https://api.github.com'
export const ACCEPT_JSON = 'application/vnd.github+json'
const INLINE_LIMIT = 1_000_000
const TREE_ENTRIES = 1000
const TREE_BYTES = 3_000_000
const RATE_WAIT_LIMIT = 60
// GitHub refuses a commit that touches a workflow from an app without that permission.
const WORKFLOW_FILE = /^\.github\/workflows\//
const REMOVED_FILE = /^(people|clubs|nations)\/[^/]+\.json$/

export type PublishErrorCode =
  | 'offline'
  | 'limit'
  | 'signed-out'
  | 'denied'
  | 'tag-taken'
  | 'moved'
  | 'too-many'
  | 'too-large'
  | 'release'
  | 'failed'

export class PublishError extends Error {
  readonly code: PublishErrorCode

  constructor(code: PublishErrorCode, message: string = code) {
    super(message)
    this.name = 'PublishError'
    this.code = code
  }
}

export interface PublishRepo {
  repo: string
  defaultBranch: string
  topics: string[]
}

export interface PublishFile {
  path: string
  bytes: Uint8Array
  extra?: boolean
}

export interface PublishProgress {
  stage: 'upload'
  done: number
  total: number | null
}

export interface PublishInput {
  token: string
  repo: string
  branch: string
  files: readonly PublishFile[]
  tag: string
  onProgress?: (progress: PublishProgress) => void
}

export interface PublishResult {
  commit: string
  url: string
}

type TreeEntry =
  | { path: string; mode: '100644'; type: 'blob'; content: string }
  | { path: string; mode: '100644'; type: 'blob'; sha: string }
  | { path: string; mode: '100644'; type: 'blob'; sha: null }

interface PendingEntry {
  entry: TreeEntry
  contentBytes: number
}

const ENCODER = new TextEncoder()
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

const encodePath = (path: string): string => path.split('/').map(encodeURIComponent).join('/')
const repoPath = (repo: string): string => encodePath(repo)

function isOk(res: Response): boolean {
  return typeof res.ok === 'boolean' ? res.ok : res.status >= 200 && res.status < 300
}

function header(res: Response, name: string): string | null {
  const headers = res.headers
  if (!headers || typeof headers.get !== 'function') return null
  return headers.get(name)
}

function secondsOf(value: string | null): number | null {
  if (value === null) return null
  const trimmed = value.trim()
  if (trimmed === '' || !/^\d+(?:\.\d+)?$/.test(trimmed)) return null
  const seconds = Number(trimmed)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

function rateLimited(res: Response): boolean {
  if (res.status === 429) return true
  if (res.status !== 403) return false
  return header(res, 'retry-after') !== null || header(res, 'x-ratelimit-remaining') === '0'
}

const wait = (seconds: number): Promise<void> => new Promise((resolve) => {
  setTimeout(resolve, Math.max(0, seconds) * 1000)
})

async function errorMessage(res: Response): Promise<string> {
  try {
    const data: unknown = await res.json()
    return isDoc(data) ? text(data.message) ?? '' : ''
  } catch {
    return ''
  }
}

interface RequestOptions {
  method?: string
  body?: unknown
  allow?: readonly number[]
  patchMoved?: boolean
}

async function request(
  fetch: FetchLike,
  token: string,
  url: string,
  options: RequestOptions = {},
): Promise<Response> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {
    Accept: ACCEPT_JSON,
    Authorization: `Bearer ${token}`,
  }
  // GitHub lets a browser keep an answer for a minute, and the author comes back from GitHub sooner than that
  const init: RequestInit = { method, headers, cache: 'no-store' }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(options.body)
  }
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(url, init)
    } catch {
      throw new PublishError('offline', 'the network is unavailable')
    }
    if (rateLimited(res)) {
      if (attempt > 0) throw new PublishError('limit', 'GitHub rate limit reached')
      const seconds = secondsOf(header(res, 'retry-after'))
      if (seconds === null || seconds > RATE_WAIT_LIMIT) throw new PublishError('limit', 'GitHub rate limit reached')
      await wait(seconds)
      continue
    }
    if (res.status === 401) throw new PublishError('signed-out', 'GitHub sign-in ended')
    if (options.allow?.includes(res.status)) return res
    if (res.status === 403) throw new PublishError('denied', 'GitHub refused the request')
    if (res.status === 404) throw new PublishError('denied', 'GitHub could not find it')
    if (res.status === 422) {
      const message = await errorMessage(res)
      if (options.patchMoved) throw new PublishError('moved', 'the branch moved')
      if (/too\s+large/i.test(message)) throw new PublishError('too-large', 'the file is too large')
      throw new PublishError('failed', message === '' ? 'GitHub answered 422' : message)
    }
    if (!isOk(res)) throw new PublishError('failed', `GitHub answered ${res.status}`)
    return res
  }
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    throw new PublishError('failed', 'GitHub sent invalid JSON')
  }
}

function nextLink(res: Response): string | null {
  const link = header(res, 'link')
  if (link === null) return null
  for (const part of link.split(',')) {
    const match = /<([^>]+)>;\s*rel="next"/.exec(part.trim())
    if (match) return match[1]!
  }
  return null
}

function repoOf(value: unknown): PublishRepo | null {
  if (!isDoc(value)) return null
  const repo = text(value.full_name)
  const defaultBranch = text(value.default_branch)
  if (repo === null || repo === '' || defaultBranch === null) return null
  if (value.private === true || value.archived === true) return null
  if (!isDoc(value.permissions) || value.permissions.push !== true) return null
  const topics = Array.isArray(value.topics) ? value.topics.filter((topic): topic is string => typeof topic === 'string') : []
  return { repo, defaultBranch, topics }
}

/** The public, unarchived repositories the token may push to, from the user's app installations, sorted by full name. */
export async function listRepos(token: string, fetch: FetchLike = globalThis.fetch): Promise<PublishRepo[]> {
  await request(fetch, token, `${API}/user`)
  const installRes = await request(fetch, token, `${API}/user/installations?per_page=100`)
  const installData = await readJson(installRes)
  if (!isDoc(installData) || !Array.isArray(installData.installations)) {
    throw new PublishError('failed', 'GitHub sent unexpected installations')
  }
  const found = new Map<string, PublishRepo>()
  for (const installation of installData.installations) {
    if (!isDoc(installation)) continue
    const id = int(installation.id)
    if (id === null) continue
    const base = `${API}/user/installations/${id}/repositories?per_page=100`
    let next: string | null = base
    let page = 1
    let collected = 0
    const seen = new Set<string>()
    while (next !== null) {
      if (seen.has(next)) break
      seen.add(next)
      const res = await request(fetch, token, next)
      const data = await readJson(res)
      const items = Array.isArray(data) ? data : isDoc(data) && Array.isArray(data.repositories) ? data.repositories : null
      if (items === null) throw new PublishError('failed', 'GitHub sent unexpected repositories')
      for (const item of items) {
        collected++
        const repo = repoOf(item)
        if (repo !== null && !found.has(repo.repo)) found.set(repo.repo, repo)
      }
      const total = isDoc(data) && typeof data.total_count === 'number' ? data.total_count : null
      const link = nextLink(res)
      if (link !== null) {
        next = /^https?:\/\//.test(link) ? link : `${API}${link.startsWith('/') ? '' : '/'}${link}`
      } else if (items.length === 100 && (total === null || collected < total)) {
        page++
        next = `${base}&page=${page}`
      } else {
        next = null
      }
    }
  }
  return [...found.values()].sort((a, b) => (a.repo < b.repo ? -1 : a.repo > b.repo ? 1 : 0))
}

/** The latest release's tag, or null when the repository has no release. */
export async function latestTag(token: string, repo: string, fetch: FetchLike = globalThis.fetch): Promise<string | null> {
  const res = await request(fetch, token, `${API}/repos/${repoPath(repo)}/releases/latest`, { allow: [404] })
  if (res.status === 404) return null
  const data = await readJson(res)
  if (!isDoc(data)) throw new PublishError('failed', 'GitHub sent an unexpected release')
  const tag = text(data.tag_name)
  if (tag === null) throw new PublishError('failed', 'GitHub sent an unexpected release')
  return tag
}

/** Deletes the repository's published releases and their tags. The files stay, and the game no longer lists the bank. */
export async function unpublish(token: string, repo: string, fetch: FetchLike = globalThis.fetch): Promise<void> {
  const base = `${API}/repos/${repoPath(repo)}`
  for (let round = 0; round < 20; round++) {
    const data = await readJson(await request(fetch, token, `${base}/releases?per_page=100`))
    if (!Array.isArray(data)) throw new PublishError('failed', 'GitHub sent unexpected releases')
    const online = data.filter((release) => isDoc(release) && release.draft !== true)
    if (online.length === 0) return
    for (const release of online) {
      const id = int(release.id)
      const tag = text(release.tag_name)
      if (id === null || tag === null) throw new PublishError('failed', 'GitHub sent an unexpected release')
      await request(fetch, token, `${base}/releases/${id}`, { method: 'DELETE', allow: [404] })
      // a tag left behind would refuse the same release later; 422 is a tag already gone
      await request(fetch, token, `${base}/git/refs/tags/${encodePath(tag)}`, { method: 'DELETE', allow: [404, 422] })
    }
  }
  throw new PublishError('failed', 'releases are still there')
}

/** The next tag after a latest release tag, or the empty string for a tag it does not know. */
export function nextTag(tag: string | null): string {
  if (tag === null) return 'v1.0'
  const minor = /^v(\d+)\.(\d+)$/.exec(tag)
  if (minor) return `v${minor[1]}.${Number(minor[2]) + 1}`
  const patch = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)
  if (patch) return `v${patch[1]}.${patch[2]}.${Number(patch[3]) + 1}`
  return ''
}

/** Whether a tag can be used as a release tag. */
export function validTag(tag: string): boolean {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(tag)) return false
  if (tag.includes('..')) return false
  if (tag.endsWith('.') || tag.endsWith('.lock')) return false
  return true
}

async function blobSha(bytes: Uint8Array): Promise<string> {
  const head = ENCODER.encode(`blob ${bytes.byteLength}\0`)
  const data = new Uint8Array(head.byteLength + bytes.byteLength)
  data.set(head, 0)
  data.set(bytes, head.byteLength)
  const digest = await globalThis.crypto.subtle.digest('SHA-1', data)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function base64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function utf8Text(bytes: Uint8Array): string | null {
  try {
    return UTF8.decode(bytes)
  } catch {
    return null
  }
}

async function readRef(fetch: FetchLike, token: string, repo: string, branch: string, allow: readonly number[]): Promise<Response> {
  return request(fetch, token, `${API}/repos/${repoPath(repo)}/git/ref/heads/${encodePath(branch)}`, { allow })
}

function shaOfRef(data: unknown): string {
  if (!isDoc(data) || !isDoc(data.object)) throw new PublishError('failed', 'GitHub sent an unexpected ref')
  const sha = text(data.object.sha)
  if (sha === null || sha === '') throw new PublishError('failed', 'GitHub sent an unexpected ref')
  return sha
}

/** Commits the changed files and removed records, then creates the release, with the steps of the publishing guide. */
export async function publish(input: PublishInput, fetch: FetchLike = globalThis.fetch): Promise<PublishResult> {
  const { token, repo, branch, tag, onProgress } = input
  const files = input.files.filter((file) => !WORKFLOW_FILE.test(file.path))
  const total = files.length
  let done = 0
  const report = (): void => {
    onProgress?.({ stage: 'upload', done, total })
  }
  report()

  const tagRes = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/ref/tags/${encodeURIComponent(tag)}`, {
    allow: [404, 409],
  })
  // 409: the repository is empty, so it has no tag
  if (tagRes.status !== 404 && tagRes.status !== 409) throw new PublishError('tag-taken', 'the tag already exists')

  let headRes = await readRef(fetch, token, repo, branch, [404, 409])
  if (headRes.status === 404 || headRes.status === 409) {
    const manifest = files.find((file) => file.path === 'manifest.json')
    if (!manifest) throw new PublishError('failed', 'the manifest is missing')
    await request(fetch, token, `${API}/repos/${repoPath(repo)}/contents/manifest.json`, {
      method: 'PUT',
      body: { message: `Publish ${tag}`, content: base64(manifest.bytes), branch },
    })
    headRes = await readRef(fetch, token, repo, branch, [404, 409])
    if (headRes.status === 404 || headRes.status === 409) throw new PublishError('failed', 'the first commit was not made')
  }
  const headSha = shaOfRef(await readJson(headRes))

  const commitRes = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/commits/${headSha}`)
  const commitData = await readJson(commitRes)
  if (!isDoc(commitData) || !isDoc(commitData.tree)) throw new PublishError('failed', 'GitHub sent an unexpected commit')
  const treeSha = text(commitData.tree.sha)
  if (treeSha === null || treeSha === '') throw new PublishError('failed', 'GitHub sent an unexpected commit')

  const treeRes = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/trees/${treeSha}?recursive=1`)
  const treeData = await readJson(treeRes)
  if (!isDoc(treeData) || !Array.isArray(treeData.tree)) throw new PublishError('failed', 'GitHub sent an unexpected tree')
  if (treeData.truncated === true) throw new PublishError('too-many', 'the repository tree is truncated')
  const existingBlobs = new Map<string, string>()
  const existingPaths = new Set<string>()
  for (const item of treeData.tree) {
    if (!isDoc(item)) continue
    const path = text(item.path)
    if (path === null || path === '') continue
    existingPaths.add(path)
    const sha = text(item.sha)
    if ((item.type === 'blob' || item.type === undefined) && sha !== null) existingBlobs.set(path, sha)
  }

  const pending: PendingEntry[] = []
  const filePaths = new Set<string>()
  for (const file of files) {
    filePaths.add(file.path)
    const existingSha = existingBlobs.get(file.path)
    if (file.extra === true && existingPaths.has(file.path)) {
      done++
      report()
      continue
    }
    const sha = await blobSha(file.bytes)
    if (file.extra !== true && existingSha === sha) {
      done++
      report()
      continue
    }
    const decoded = utf8Text(file.bytes)
    if (decoded !== null && file.bytes.byteLength <= INLINE_LIMIT) {
      pending.push({
        entry: { path: file.path, mode: '100644', type: 'blob', content: decoded },
        contentBytes: file.bytes.byteLength,
      })
    } else {
      const encoding = decoded === null ? 'base64' : 'utf-8'
      const blobRes = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/blobs`, {
        method: 'POST',
        body: encoding === 'utf-8'
          ? { content: decoded, encoding: 'utf-8' }
          : { content: base64(file.bytes), encoding: 'base64' },
      })
      const blobData = await readJson(blobRes)
      const blob = isDoc(blobData) ? text(blobData.sha) : null
      if (blob === null || blob === '') throw new PublishError('failed', 'GitHub sent an unexpected blob')
      pending.push({
        entry: { path: file.path, mode: '100644', type: 'blob', sha: blob },
        contentBytes: 0,
      })
    }
  }

  for (const [path, sha] of existingBlobs) {
    if (!REMOVED_FILE.test(path) || filePaths.has(path)) continue
    if (sha === '') continue
    pending.push({
      entry: { path, mode: '100644', type: 'blob', sha: null },
      contentBytes: 0,
    })
  }

  let commitSha = headSha
  if (pending.length > 0) {
    let base = treeSha
    let batch: TreeEntry[] = []
    let batchBytes = 0
    const flush = async (): Promise<void> => {
      if (batch.length === 0) return
      const res = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/trees`, {
        method: 'POST',
        body: { base_tree: base, tree: batch },
      })
      const data = await readJson(res)
      const sha = isDoc(data) ? text(data.sha) : null
      if (sha === null || sha === '') throw new PublishError('failed', 'GitHub sent an unexpected tree')
      base = sha
      done += batch.filter((entry) => !('sha' in entry) || entry.sha !== null).length
      report()
      batch = []
      batchBytes = 0
    }
    for (const item of pending) {
      if (batch.length >= TREE_ENTRIES || (batch.length > 0 && batchBytes + item.contentBytes > TREE_BYTES)) await flush()
      batch.push(item.entry)
      batchBytes += item.contentBytes
    }
    await flush()

    const commitBody = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/commits`, {
      method: 'POST',
      body: { message: `Publish ${tag}`, tree: base, parents: [headSha] },
    })
    const newCommit = await readJson(commitBody)
    const sha = isDoc(newCommit) ? text(newCommit.sha) : null
    if (sha === null || sha === '') throw new PublishError('failed', 'GitHub sent an unexpected commit')
    commitSha = sha

    const patchRes = await request(fetch, token, `${API}/repos/${repoPath(repo)}/git/refs/heads/${encodePath(branch)}`, {
      method: 'PATCH',
      body: { sha: commitSha, force: false },
      allow: [422],
      patchMoved: true,
    })
    if (patchRes.status === 422) throw new PublishError('moved', 'the branch moved')
  }

  let releaseRes: Response
  try {
    releaseRes = await request(fetch, token, `${API}/repos/${repoPath(repo)}/releases`, {
      method: 'POST',
      body: { tag_name: tag, target_commitish: commitSha, name: tag },
    })
  } catch (err) {
    if (err instanceof PublishError && err.code === 'signed-out') throw err
    throw new PublishError('release', err instanceof Error ? err.message : 'the release failed')
  }
  const releaseData = await readJson(releaseRes)
  const url = isDoc(releaseData) ? text(releaseData.html_url) : null
  if (url === null || url === '') throw new PublishError('release', 'GitHub sent an unexpected release')
  return { commit: commitSha, url }
}
