import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import {
  PublishError, latestTag, listRepos, nextTag, publish, unpublish, validTag, type PublishFile, type PublishProgress,
} from '../src/core/publish.ts'
import type { FetchLike } from '../src/core/github.ts'

const ENCODER = new TextEncoder()
const REPO = 'owner/bank'

const encode = (value: string): Uint8Array => ENCODER.encode(value)
const file = (path: string, value: string | Uint8Array, extra = false): PublishFile => ({
  path, bytes: typeof value === 'string' ? encode(value) : value, ...(extra ? { extra: true } : {}),
})
const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')

function gitBlobSha(bytes: Uint8Array): string {
  return createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex')
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', ...headers } })
}

interface FakeRequest {
  method: string
  url: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | null
  headers: Record<string, string>
}

type Hook = (request: FakeRequest) => Response | null

interface FakeCommit {
  treeSha: string
  message: string
  parents: string[]
}

interface FakeRelease {
  tag_name: string
  name?: string
  target_commitish?: string
  html_url: string
}

class FakeGitHub {
  token = 'tok'
  calls: FakeRequest[] = []
  hooks: Hook[] = []
  branches = new Map<string, string>()
  commits = new Map<string, FakeCommit>()
  trees = new Map<string, Map<string, Uint8Array>>()
  blobs = new Map<string, Uint8Array>()
  tags = new Map<string, string>()
  releases: FakeRelease[] = []
  counter = 0
  emptyStatus: 409 | 404 = 409
  truncated = false
  moved = false
  releaseFailures = 0
  installations: unknown[] = [{ id: 1 }]
  installationRepos = new Map<number, unknown[]>()
  onRequest: ((request: FakeRequest) => Response | null) | null = null

  constructor() {
    this.installationRepos.set(1, [])
  }

  #next(prefix: string): string {
    this.counter++
    return `${prefix}-${this.counter}`
  }

  #storeTree(tree: Map<string, Uint8Array>): string {
    const sha = this.#next('tree')
    this.trees.set(sha, tree)
    return sha
  }

  #storeCommit(treeSha: string, message: string, parents: string[]): string {
    const sha = this.#next('commit')
    this.commits.set(sha, { treeSha, message, parents })
    return sha
  }

  seed(files: Record<string, string | Uint8Array>, branch = 'main'): { treeSha: string; commitSha: string } {
    const tree = new Map<string, Uint8Array>()
    for (const [path, content] of Object.entries(files)) {
      tree.set(path, typeof content === 'string' ? encode(content) : content)
    }
    const treeSha = this.#storeTree(tree)
    const commitSha = this.#storeCommit(treeSha, 'initial', [])
    this.branches.set(branch, commitSha)
    return { treeSha, commitSha }
  }

  treeAt(sha: string): Map<string, Uint8Array> | undefined {
    return this.trees.get(sha)
  }

  headTree(branch = 'main'): Map<string, Uint8Array> | undefined {
    const commit = this.branches.get(branch)
    if (!commit) return undefined
    const data = this.commits.get(commit)
    return data ? this.trees.get(data.treeSha) : undefined
  }

  callsOf(method: string, part: string): FakeRequest[] {
    return this.calls.filter((call) => call.method === method && call.path.includes(part))
  }

  fetch: FetchLike = async (url, init) => {
    const parsed = new URL(url)
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = (init?.headers ?? {}) as Record<string, string>
    let body: Record<string, unknown> | null = null
    if (typeof init?.body === 'string') body = JSON.parse(init.body) as Record<string, unknown>
    const request: FakeRequest = { method, url, path: parsed.pathname, query: parsed.searchParams, body, headers }
    this.calls.push(request)
    const hook = this.onRequest?.(request) ?? null
    if (hook) return hook
    if (headers.Authorization !== `Bearer ${this.token}`) return json({ message: 'Bad credentials' }, 401)
    if (method === 'GET' && request.path === '/user') return json({ login: 'octo' })
    if (method === 'GET' && request.path === '/user/installations') {
      return json({ total_count: this.installations.length, installations: this.installations })
    }
    const installMatch = /^\/user\/installations\/(\d+)\/repositories$/.exec(request.path)
    if (method === 'GET' && installMatch) {
      const id = Number(installMatch[1])
      const items = this.installationRepos.get(id) ?? []
      const perPage = Number(request.query.get('per_page') ?? '30')
      const page = Number(request.query.get('page') ?? '1')
      const start = (page - 1) * perPage
      return json({ total_count: items.length, repositories: items.slice(start, start + perPage) })
    }
    const prefix = `/repos/${REPO}`
    if (!request.path.startsWith(prefix)) return json({ message: 'Not Found' }, 404)
    const rest = request.path.slice(prefix.length)

    if (method === 'GET' && rest === '/releases/latest') {
      const release = this.releases.at(-1)
      if (!release) return json({ message: 'Not Found' }, 404)
      return json({ tag_name: release.tag_name, name: release.name ?? release.tag_name, html_url: release.html_url })
    }
    const tagMatch = /^\/git\/ref\/tags\/(.+)$/.exec(rest)
    if (method === 'GET' && tagMatch) {
      const tag = decodeURIComponent(tagMatch[1]!)
      const release = this.releases.find((item) => item.tag_name === tag)
      const sha = this.tags.get(tag) ?? release?.target_commitish ?? (release ? 'release-sha' : undefined)
      if (sha === undefined && this.branches.size === 0) return json({ message: 'Git Repository is empty.' }, this.emptyStatus)
      if (sha === undefined) return json({ message: 'Not Found' }, 404)
      return json({ ref: `refs/tags/${tag}`, object: { sha, type: 'commit' } })
    }
    const headMatch = /^\/git\/ref\/heads\/(.+)$/.exec(rest)
    if (method === 'GET' && headMatch) {
      const branch = headMatch[1]!.split('/').map(decodeURIComponent).join('/')
      const sha = this.branches.get(branch)
      if (sha !== undefined) return json({ ref: `refs/heads/${branch}`, object: { sha, type: 'commit' } })
      if (this.branches.size === 0) return json({ message: 'Git Repository is empty.' }, this.emptyStatus)
      return json({ message: 'Not Found' }, 404)
    }
    const patchMatch = /^\/git\/refs\/heads\/(.+)$/.exec(rest)
    if (method === 'PATCH' && patchMatch) {
      const branch = patchMatch[1]!.split('/').map(decodeURIComponent).join('/')
      if (this.moved) return json({ message: 'Update is not a fast forward' }, 422)
      if (body?.force !== false) return json({ message: 'force must be false' }, 422)
      const sha = String(body?.sha ?? '')
      if (!this.commits.has(sha)) return json({ message: 'No commit' }, 422)
      this.branches.set(branch, sha)
      return json({ ref: `refs/heads/${branch}`, object: { sha, type: 'commit' } })
    }
    if (method === 'PUT' && rest === '/contents/manifest.json') {
      const bytes = Buffer.from(String(body?.content ?? ''), 'base64')
      const branch = typeof body?.branch === 'string' ? body.branch : 'main'
      const existing = this.branches.get(branch)
      const tree = existing
        ? new Map(this.trees.get(this.commits.get(existing)!.treeSha)!)
        : new Map<string, Uint8Array>()
      tree.set('manifest.json', new Uint8Array(bytes))
      const treeSha = this.#storeTree(tree)
      const commitSha = this.#storeCommit(treeSha, String(body?.message ?? ''), existing ? [existing] : [])
      this.branches.set(branch, commitSha)
      return json({ content: { path: 'manifest.json' }, commit: { sha: commitSha } }, 201)
    }
    const commitMatch = /^\/git\/commits\/(.+)$/.exec(rest)
    if (method === 'GET' && commitMatch) {
      const commit = this.commits.get(decodeURIComponent(commitMatch[1]!))
      if (!commit) return json({ message: 'Not Found' }, 404)
      return json({ sha: commitMatch[1], tree: { sha: commit.treeSha }, message: commit.message, parents: commit.parents })
    }
    if (method === 'POST' && rest === '/git/commits') {
      const treeSha = String(body?.tree ?? '')
      if (!this.trees.has(treeSha)) return json({ message: 'No tree' }, 422)
      const parents = Array.isArray(body?.parents) ? body.parents.map(String) : []
      const sha = this.#storeCommit(treeSha, String(body?.message ?? ''), parents)
      return json({ sha, tree: { sha: treeSha }, parents }, 201)
    }
    const treeMatch = /^\/git\/trees\/(.+)$/.exec(rest)
    if (method === 'GET' && treeMatch) {
      const tree = this.trees.get(decodeURIComponent(treeMatch[1]!))
      if (!tree) return json({ message: 'Not Found' }, 404)
      const entries = [...tree.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([path, bytes]) => ({
        path, mode: '100644', type: 'blob', sha: gitBlobSha(bytes), size: bytes.byteLength,
      }))
      return json({ sha: treeMatch[1], tree: entries, truncated: this.truncated })
    }
    if (method === 'POST' && rest === '/git/trees') {
      const base = this.trees.get(String(body?.base_tree ?? ''))
      if (!base) return json({ message: 'No base tree' }, 422)
      const tree = new Map(base)
      const entries = Array.isArray(body?.tree) ? body.tree : []
      for (const raw of entries) {
        if (!raw || typeof raw !== 'object') continue
        const entry = raw as Record<string, unknown>
        const path = String(entry.path)
        if (entry.sha === null) {
          tree.delete(path)
        } else if (typeof entry.content === 'string') {
          tree.set(path, encode(entry.content))
        } else if (typeof entry.sha === 'string') {
          const blob = this.blobs.get(entry.sha)
          if (!blob) return json({ message: 'No blob' }, 422)
          tree.set(path, blob)
        }
      }
      const sha = this.#storeTree(tree)
      return json({ sha, tree: entries }, 201)
    }
    if (method === 'POST' && rest === '/git/blobs') {
      const bytes = body?.encoding === 'base64'
        ? new Uint8Array(Buffer.from(String(body?.content ?? ''), 'base64'))
        : encode(String(body?.content ?? ''))
      const sha = gitBlobSha(bytes)
      this.blobs.set(sha, bytes)
      return json({ sha }, 201)
    }
    if (method === 'POST' && rest === '/releases') {
      if (this.releaseFailures > 0) {
        this.releaseFailures--
        return json({ message: 'boom' }, 500)
      }
      const tag = String(body?.tag_name ?? '')
      if (this.releases.some((release) => release.tag_name === tag)) return json({ message: 'already_exists' }, 422)
      const release: FakeRelease = {
        tag_name: tag,
        name: typeof body?.name === 'string' ? body.name : tag,
        target_commitish: typeof body?.target_commitish === 'string' ? body.target_commitish : undefined,
        html_url: `https://github.com/${REPO}/releases/tag/${encodeURIComponent(tag)}`,
      }
      this.releases.push(release)
      this.tags.set(tag, String(body?.target_commitish ?? ''))
      return json(release, 201)
    }
    return json({ message: 'Not Found' }, 404)
  }
}

function expectCode(code: string) {
  return (err: unknown): boolean => err instanceof PublishError && err.code === code
}

const baseFiles = (): PublishFile[] => [
  file('manifest.json', '{"name":"Bank"}'),
  file('people/one.json', '{"name":"One"}'),
  file('build/almanac.json', '{"built":true}'),
  file('README.md', '# Bank\n', true),
]

test('nextTag and validTag follow the release rules', () => {
  assert.equal(nextTag(null), 'v1.0')
  assert.equal(nextTag('v1.2'), 'v1.3')
  assert.equal(nextTag('v2.9.9'), 'v2.9.10')
  assert.equal(nextTag('v1'), '')
  assert.equal(nextTag('1.0'), '')
  assert.equal(nextTag('release/2'), '')
  assert.equal(validTag('v1.0'), true)
  assert.equal(validTag('A.b-c_1'), true)
  assert.equal(validTag(''), false)
  assert.equal(validTag('-v1'), false)
  assert.equal(validTag('v1..0'), false)
  assert.equal(validTag('v1.'), false)
  assert.equal(validTag('v1.lock'), false)
  assert.equal(validTag('a'.repeat(101)), false)
})

test('listRepos reads installations, pages, filters and sorts repositories', async () => {
  const fake = new FakeGitHub()
  fake.installations = [{ id: 1 }, { id: 2 }]
  const many: unknown[] = []
  for (let i = 0; i < 120; i++) {
    many.push({
      full_name: `owner/repo-${String(i).padStart(3, '0')}`,
      default_branch: 'main',
      private: false,
      archived: false,
      permissions: { push: true },
      topics: i === 0 ? ['open-football-almanac'] : [],
    })
  }
  fake.installationRepos.set(1, [
    ...many,
    { full_name: 'owner/private', default_branch: 'main', private: true, archived: false, permissions: { push: true }, topics: [] },
    { full_name: 'owner/archived', default_branch: 'main', private: false, archived: true, permissions: { push: true }, topics: [] },
    { full_name: 'owner/read-only', default_branch: 'main', private: false, archived: false, permissions: { push: false }, topics: [] },
  ])
  fake.installationRepos.set(2, [
    { full_name: 'alpha/bank', default_branch: 'trunk', private: false, archived: false, permissions: { push: true }, topics: ['x'] },
  ])
  const repos = await listRepos('tok', fake.fetch)
  assert.equal(repos.length, 121)
  assert.equal(repos[0]!.repo, 'alpha/bank')
  assert.equal(repos[0]!.defaultBranch, 'trunk')
  assert.deepEqual(repos[0]!.topics, ['x'])
  assert.equal(repos.some((repo) => repo.repo === 'owner/private'), false)
  assert.equal(repos.some((repo) => repo.repo === 'owner/archived'), false)
  assert.equal(repos.some((repo) => repo.repo === 'owner/read-only'), false)
  assert.equal(repos.at(-1)!.repo, 'owner/repo-119')
  assert.equal(fake.calls[0]!.path, '/user')
  assert.equal(fake.calls[1]!.path, '/user/installations')
  const repoCalls = fake.calls.filter((call) => call.path.includes('/repositories'))
  assert.equal(repoCalls.filter((call) => call.path.includes('/1/repositories')).length, 2)
  assert.equal(repoCalls[0]!.query.get('per_page'), '100')
  assert.equal(repoCalls[1]!.query.get('page'), '2')
})

test('latestTag returns the tag or null on 404', async () => {
  const fake = new FakeGitHub()
  assert.equal(await latestTag('tok', REPO, fake.fetch), null)
  fake.releases.push({ tag_name: 'v1.2.3', html_url: 'https://example.test/r' })
  assert.equal(await latestTag('tok', REPO, fake.fetch), 'v1.2.3')
})

test('unpublish deletes every published release with its tag, and leaves drafts', async () => {
  let releases = [{ id: 1, tag_name: 'v1.1' }, { id: 2, tag_name: 'v1.0' }, { id: 3, tag_name: 'next', draft: true }]
  const deleted: string[] = []
  const fetch: FetchLike = async (url, init) => {
    const path = new URL(url).pathname.replace('/repos/owner/bank/', '')
    if (init?.method !== 'DELETE') return json(releases)
    deleted.push(path)
    releases = releases.filter((release) => path !== `releases/${release.id}`)
    return path === 'git/refs/tags/v1.0' ? json({ message: 'Reference does not exist' }, 422) : new Response(null, { status: 204 })
  }
  await unpublish('tok', REPO, fetch)
  assert.deepEqual(deleted, ['releases/1', 'git/refs/tags/v1.1', 'releases/2', 'git/refs/tags/v1.0'])
  await assert.rejects(unpublish('tok', REPO, async () => json({}, 403)), (err: PublishError) => err.code === 'denied')
})

test('an empty repository gets its first commit with manifest.json, then the rest and the release', async () => {
  for (const emptyStatus of [409, 404] as const) {
    const fake = new FakeGitHub()
    fake.emptyStatus = emptyStatus
    const progress: PublishProgress[] = []
    const files = baseFiles()
    const result = await publish({
      token: 'tok', repo: REPO, branch: 'main', files, tag: 'v1.0',
      onProgress: (p) => progress.push(p),
    }, fake.fetch)
    const put = fake.callsOf('PUT', '/contents/manifest.json')
    assert.equal(put.length, 1)
    assert.equal(put[0]!.body?.content, b64(encode('{"name":"Bank"}')))
    const tree = fake.headTree('main')!
    assert.deepEqual([...tree.keys()].sort(), ['README.md', 'build/almanac.json', 'manifest.json', 'people/one.json'])
    assert.equal(new TextDecoder().decode(tree.get('people/one.json')!), '{"name":"One"}')
    assert.equal(result.commit, fake.branches.get('main'))
    assert.equal(fake.releases.length, 1)
    assert.equal(fake.releases[0]!.tag_name, 'v1.0')
    assert.equal(fake.releases[0]!.target_commitish, result.commit)
    assert.equal(result.url, `https://github.com/${REPO}/releases/tag/v1.0`)
    const commits = [...fake.commits.entries()]
    const last = commits.at(-1)!
    assert.equal(last[1].message, 'Publish v1.0')
    assert.deepEqual(last[1].parents, [commits.at(-2)![0]])
    assert.equal(progress[0]!.stage, 'upload')
    assert.equal(progress[0]!.done, 0)
    assert.equal(progress.at(-1)!.done, files.length)
    assert.equal(progress.at(-1)!.total, files.length)
  }
})

test('unchanged files make no commit and keep an existing README, and the release goes on the head', async () => {
  const fake = new FakeGitHub()
  const seeded = fake.seed({
    'manifest.json': '{"name":"Bank"}',
    'people/one.json': '{"name":"One"}',
    'build/almanac.json': '{"built":true}',
    'README.md': '# Old README\n',
  })
  const result = await publish({
    token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0',
  }, fake.fetch)
  assert.equal(result.commit, seeded.commitSha)
  assert.equal(fake.callsOf('POST', '/git/commits').length, 0)
  assert.equal(fake.callsOf('POST', '/git/trees').length, 0)
  assert.equal(fake.callsOf('PATCH', '/git/refs').length, 0)
  assert.equal(fake.callsOf('POST', '/git/blobs').length, 0)
  assert.equal(new TextDecoder().decode(fake.headTree('main')!.get('README.md')!), '# Old README\n')
  assert.equal(fake.releases[0]!.target_commitish, seeded.commitSha)
})

test('a changed file is written, unchanged files are skipped and removed records are deleted', async () => {
  const fake = new FakeGitHub()
  const seeded = fake.seed({
    'manifest.json': '{"name":"Bank"}',
    'people/one.json': '{"name":"Old One"}',
    'people/old.json': '{"name":"Old"}',
    'clubs/old.json': '{}',
    'nations/old.json': '{}',
    'build/almanac.json': '{"built":true}',
    'README.md': '# Keep\n',
    'notes/keep.txt': 'keep',
  })
  const files = [
    file('manifest.json', '{"name":"Bank"}'),
    file('people/one.json', '{"name":"One"}'),
    file('build/almanac.json', '{"built":true}'),
  ]
  const result = await publish({ token: 'tok', repo: REPO, branch: 'main', files, tag: 'v1.1' }, fake.fetch)
  assert.notEqual(result.commit, seeded.commitSha)
  const treeCalls = fake.callsOf('POST', '/git/trees')
  assert.equal(treeCalls.length, 1)
  const entries = treeCalls[0]!.body?.tree as { path: string; sha?: string | null; content?: string }[]
  const byPath = new Map(entries.map((entry) => [entry.path, entry]))
  assert.equal(byPath.get('people/one.json')?.content, '{"name":"One"}')
  assert.equal(byPath.has('manifest.json'), false)
  assert.equal(byPath.has('build/almanac.json'), false)
  for (const path of ['people/old.json', 'clubs/old.json', 'nations/old.json']) {
    assert.equal(byPath.get(path)?.sha, null, path)
  }
  assert.equal(byPath.has('README.md'), false)
  assert.equal(byPath.has('notes/keep.txt'), false)
  const tree = fake.headTree('main')!
  assert.deepEqual([...tree.keys()].sort(), ['README.md', 'build/almanac.json', 'manifest.json', 'notes/keep.txt', 'people/one.json'])
  assert.equal(new TextDecoder().decode(tree.get('people/one.json')!), '{"name":"One"}')
  assert.equal(new TextDecoder().decode(tree.get('README.md')!), '# Keep\n')
})

test('over 1000 changed files are chained across trees and the 3,000,000-byte limit splits them', async () => {
  const fake = new FakeGitHub()
  const seeded = fake.seed({ 'README.md': 'base' })
  const many: PublishFile[] = []
  for (let i = 0; i < 1001; i++) many.push(file(`people/p-${String(i).padStart(4, '0')}.json`, `{"n":${i}}`))
  const steps: number[] = []
  await publish({
    token: 'tok', repo: REPO, branch: 'main', files: many, tag: 'v2.0', onProgress: (p) => steps.push(p.done),
  }, fake.fetch)
  assert.deepEqual(steps, [0, 1000, 1001])
  const trees = fake.callsOf('POST', '/git/trees')
  assert.equal(trees.length, 2)
  assert.equal((trees[0]!.body?.tree as unknown[]).length, 1000)
  assert.equal((trees[1]!.body?.tree as unknown[]).length, 1)
  assert.equal(trees[0]!.body?.base_tree, seeded.treeSha)
  const created = [...fake.trees.keys()].filter((sha) => sha !== seeded.treeSha)
  assert.equal(trees[1]!.body?.base_tree, created[0])
  assert.equal(fake.headTree('main')!.size, 1002)

  const big = new FakeGitHub()
  big.seed({ 'README.md': 'base' })
  const large: PublishFile[] = [
    file('a.txt', 'a'.repeat(900_000)),
    file('b.txt', 'b'.repeat(900_000)),
    file('c.txt', 'c'.repeat(900_000)),
    file('d.txt', 'd'.repeat(900_000)),
  ]
  await publish({ token: 'tok', repo: REPO, branch: 'main', files: large, tag: 'v3.0' }, big.fetch)
  const bigTrees = big.callsOf('POST', '/git/trees')
  assert.equal(bigTrees.length, 2)
  assert.equal((bigTrees[0]!.body?.tree as unknown[]).length, 3)
  assert.equal((bigTrees[1]!.body?.tree as unknown[]).length, 1)
})

test('a large UTF-8 file and a non-UTF-8 file go through blobs first', async () => {
  const fake = new FakeGitHub()
  fake.seed({ 'README.md': 'base' })
  const bigText = 'x'.repeat(1_000_001)
  const binary = new Uint8Array([0xff, 0xfe, 0x00, 0x01])
  const files = [file('big.txt', bigText), file('binary.bin', binary)]
  await publish({ token: 'tok', repo: REPO, branch: 'main', files, tag: 'v1.0' }, fake.fetch)
  const blobs = fake.callsOf('POST', '/git/blobs')
  assert.equal(blobs.length, 2)
  const utf8 = blobs.find((call) => call.body?.encoding === 'utf-8')!
  assert.equal(utf8.body?.content, bigText)
  const base64 = blobs.find((call) => call.body?.encoding === 'base64')!
  assert.equal(base64.body?.content, b64(binary))
  const trees = fake.callsOf('POST', '/git/trees')
  const entries = trees[0]!.body?.tree as { path: string; sha?: string; content?: string }[]
  for (const entry of entries) {
    assert.equal(entry.content, undefined)
    assert.equal(typeof entry.sha, 'string')
  }
  assert.equal(fake.headTree('main')!.get('big.txt')!.byteLength, 1_000_001)
  assert.deepEqual([...fake.headTree('main')!.get('binary.bin')!], [...binary])
})

test('a workflow file is left out, because GitHub refuses it from the app', async () => {
  const fake = new FakeGitHub()
  fake.seed({ 'README.md': 'base' })
  const files = [...baseFiles(), { ...file('.github/workflows/ci.yml', 'on: push'), extra: true }]
  await publish({ token: 'tok', repo: REPO, branch: 'main', files, tag: 'v1.0' }, fake.fetch)
  assert.equal(fake.headTree('main')!.has('.github/workflows/ci.yml'), false)
  assert.equal(fake.headTree('main')!.has('people/one.json'), true)
})

test('a taken tag stops before any write', async () => {
  const fake = new FakeGitHub()
  fake.seed({ 'manifest.json': '{}' })
  fake.releases.push({ tag_name: 'v1.0', html_url: 'https://example.test/r' })
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, fake.fetch),
    expectCode('tag-taken'),
  )
  assert.equal(fake.calls.length, 1)
  assert.equal(fake.calls[0]!.method, 'GET')
  assert.equal(fake.calls[0]!.path, `/repos/${REPO}/git/ref/tags/v1.0`)
})

test('a moved branch is reported after the commit is made and no release is created', async () => {
  const fake = new FakeGitHub()
  fake.seed({ 'manifest.json': '{}' })
  fake.moved = true
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, fake.fetch),
    expectCode('moved'),
  )
  assert.equal(fake.callsOf('POST', '/git/commits').length, 1)
  assert.equal(fake.callsOf('PATCH', '/git/refs').length, 1)
  assert.equal(fake.callsOf('POST', '/releases').length, 0)
})

test('a rate-limited request waits and retries once, and a long or unmarked limit gives up', async () => {
  const fake = new FakeGitHub()
  fake.seed({ 'manifest.json': '{}' })
  let limited = 0
  fake.onRequest = (request) => {
    if (request.method === 'GET' && request.path.endsWith('/git/ref/tags/v1.0') && limited === 0) {
      limited++
      return json({ message: 'slow down' }, 429, { 'retry-after': '0' })
    }
    return null
  }
  await publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, fake.fetch)
  assert.equal(limited, 1)
  assert.equal(fake.calls.filter((call) => call.path.endsWith('/git/ref/tags/v1.0')).length, 2)

  const giveUp = new FakeGitHub()
  giveUp.onRequest = () => json({ message: 'slow down' }, 429, { 'retry-after': '61' })
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, giveUp.fetch),
    expectCode('limit'),
  )
  assert.equal(giveUp.calls.length, 1)

  const remaining = new FakeGitHub()
  remaining.onRequest = () => json({ message: 'rate limit' }, 403, { 'x-ratelimit-remaining': '0' })
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, remaining.fetch),
    expectCode('limit'),
  )
  assert.equal(remaining.calls.length, 1)
})

test('errors map to their codes: 401, 403, 404, 422 too large, truncated tree, offline', async () => {
  const unauthorized = new FakeGitHub()
  unauthorized.onRequest = () => json({ message: 'Bad credentials' }, 401)
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, unauthorized.fetch),
    expectCode('signed-out'),
  )

  const denied = new FakeGitHub()
  denied.onRequest = () => json({ message: 'Forbidden' }, 403)
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, denied.fetch),
    expectCode('denied'),
  )

  const missing = new FakeGitHub()
  missing.onRequest = () => json({ message: 'Not Found' }, 404)
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, missing.fetch),
    expectCode('denied'),
  )

  const tooLarge = new FakeGitHub()
  tooLarge.onRequest = () => json({ message: 'Sorry, this file is too large' }, 422)
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, tooLarge.fetch),
    expectCode('too-large'),
  )

  const truncated = new FakeGitHub()
  truncated.seed({ 'manifest.json': '{}' })
  truncated.truncated = true
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, truncated.fetch),
    expectCode('too-many'),
  )
  assert.equal(truncated.callsOf('POST', '/git/trees').length, 0)

  const offline: FetchLike = async () => { throw new TypeError('offline') }
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, offline),
    expectCode('offline'),
  )
})

test('a release failure reports release, and publishing again only creates the release', async () => {
  const fake = new FakeGitHub()
  const seeded = fake.seed({ 'manifest.json': '{}' })
  fake.releaseFailures = 1
  await assert.rejects(
    publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, fake.fetch),
    expectCode('release'),
  )
  const firstCommit = fake.branches.get('main')!
  assert.notEqual(firstCommit, seeded.commitSha)
  const commitsAfterFirst = fake.callsOf('POST', '/git/commits').length
  assert.equal(fake.releases.length, 0)

  const result = await publish({ token: 'tok', repo: REPO, branch: 'main', files: baseFiles(), tag: 'v1.0' }, fake.fetch)
  assert.equal(result.commit, firstCommit)
  assert.equal(fake.callsOf('POST', '/git/commits').length, commitsAfterFirst)
  assert.equal(fake.callsOf('PATCH', '/git/refs').length, 1)
  assert.equal(fake.releases.length, 1)
  assert.equal(fake.releases[0]!.target_commitish, firstCommit)
  assert.equal(fake.releases[0]!.tag_name, 'v1.0')
})

test('the branch is encoded segment by segment', async () => {
  const fake = new FakeGitHub()
  fake.seed({ 'manifest.json': '{}' }, 'release/next one')
  await publish({ token: 'tok', repo: REPO, branch: 'release/next one', files: baseFiles(), tag: 'v1.0' }, fake.fetch)
  const refs = fake.calls.filter((call) => call.method === 'GET' && call.path.includes('/git/ref/heads/'))
  assert.equal(refs.length, 1)
  assert.ok(refs[0]!.path.endsWith('/git/ref/heads/release/next%20one'))
  const patches = fake.calls.filter((call) => call.method === 'PATCH')
  assert.equal(patches.length, 1)
  assert.ok(patches[0]!.path.endsWith('/git/refs/heads/release/next%20one'))
})
