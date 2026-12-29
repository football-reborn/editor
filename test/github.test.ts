import test from 'node:test'
import assert from 'node:assert/strict'

import { createGitHub, GitHubError, OFFICIAL, TOPIC } from '../src/core/github.ts'
import { LIMITS } from '../src/core/read.ts'
import type { FetchLike } from '../src/core/github.ts'

const COMMIT = '0123456789abcdef0123456789abcdef01234567'

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

test('search calls the topic endpoint, validates names and puts the official repo first once', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init })
    return json({
      items: [
        { full_name: 'someone/other-almanac', description: 'Other', stargazers_count: 12 },
        { full_name: 'bad name/repo', description: 'Bad', stargazers_count: 99 },
        { full_name: 'owner/..', description: 'Traversal', stargazers_count: 98 },
        { full_name: OFFICIAL, description: 'Official', stargazers_count: 50 },
        { full_name: OFFICIAL, description: 'Duplicate', stargazers_count: 51 },
        { full_name: 'x/y', description: null, stargazers_count: 3.5 },
        { full_name: 5 },
      ],
    })
  }
  const gh = createGitHub(fetch)
  const result = await gh.search()
  assert.equal(calls[0].url, `https://api.github.com/search/repositories?q=topic:${TOPIC}&sort=stars&order=desc&per_page=50`)
  assert.equal((calls[0].init?.headers as Record<string, string>).Accept, 'application/vnd.github+json')
  assert.deepEqual(result, [
    { repo: OFFICIAL, description: 'Official', stars: 50 },
    { repo: 'someone/other-almanac', description: 'Other', stars: 12 },
    { repo: 'x/y', description: '', stars: 0 },
  ])
})

test('search adds the official repo when the API leaves it out', async () => {
  const gh = createGitHub(async () => json({ items: [{ full_name: 'a/b', description: 'B', stargazers_count: 1 }] }))
  const result = await gh.search()
  assert.deepEqual(result[0], { repo: OFFICIAL, description: '', stars: 0 })
  assert.equal(result.filter((r) => r.repo === OFFICIAL).length, 1)
})

test('search maps offline, rate limit and malformed answers', async () => {
  const offline = createGitHub(async () => { throw new TypeError('network') })
  await assert.rejects(offline.search(), (err: unknown) => err instanceof GitHubError && err.code === 'offline')
  for (const status of [403, 429]) {
    const gh = createGitHub(async () => new Response('', { status }))
    await assert.rejects(gh.search(), (err: unknown) => err instanceof GitHubError && err.code === 'limit')
  }
  const badJson = createGitHub(async () => new Response('not json', { status: 200 }))
  await assert.rejects(badJson.search(), (err: unknown) => err instanceof GitHubError && err.code === 'failed')
  const badShape = createGitHub(async () => json({ items: 'no' }))
  await assert.rejects(badShape.search(), (err: unknown) => err instanceof GitHubError && err.code === 'failed')
  const server = createGitHub(async () => new Response('', { status: 500 }))
  await assert.rejects(server.search(), (err: unknown) => err instanceof GitHubError && err.code === 'failed')
})

test('download resolves the latest release, its commit and the built file stream', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init })
    if (url.endsWith('/releases/latest')) {
      return json({ tag_name: 'v1.2.3', name: '  Spring Edition  ', draft: false, prerelease: false })
    }
    if (url.includes('/commits/')) return new Response(COMMIT + '\n', { status: 200 })
    if (url.startsWith('https://raw.githubusercontent.com/')) return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    return new Response('', { status: 404 })
  }
  const progress: number[] = []
  const gh = createGitHub(fetch)
  const result = await gh.download('someone/almanac', (received) => progress.push(received))
  assert.deepEqual([...result.bytes], [1, 2, 3, 4])
  assert.equal(result.version, 'Spring Edition')
  assert.equal(calls[0].url, 'https://api.github.com/repos/someone/almanac/releases/latest')
  assert.equal(calls[1].url, `https://api.github.com/repos/someone/almanac/commits/${encodeURIComponent('v1.2.3')}`)
  assert.equal((calls[1].init?.headers as Record<string, string>).Accept, 'application/vnd.github.sha')
  assert.equal(calls[2].url, `https://raw.githubusercontent.com/someone/almanac/${COMMIT}/build/almanac.json`)
  assert.equal(progress.at(-1), 4)
})

test('download falls back to the tag as version and encodes a tag with a slash', async () => {
  const calls: string[] = []
  const fetch: FetchLike = async (url) => {
    calls.push(url)
    if (url.endsWith('/releases/latest')) return json({ tag_name: 'release/2', name: '   ' })
    if (url.includes('/commits/')) return new Response(COMMIT, { status: 200 })
    return new Response(new Uint8Array([9]), { status: 200 })
  }
  const result = await createGitHub(fetch).download('someone/almanac')
  assert.equal(result.version, 'release/2')
  assert.equal(calls[1], 'https://api.github.com/repos/someone/almanac/commits/release%2F2')
})

test('download reports no-release, no-build, limit, offline and bad answers', async () => {
  const notFound = createGitHub(async () => new Response('', { status: 404 }))
  await assert.rejects(notFound.download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'no-release')
  for (const release of [
    { tag_name: 'v1', draft: true },
    { tag_name: 'v1', prerelease: true },
    { name: 'No tag' },
    { tag_name: '  ' },
  ]) {
    const gh = createGitHub(async () => json(release))
    await assert.rejects(gh.download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'no-release')
  }
  const noBuild = createGitHub(async (url) => {
    if (url.endsWith('/releases/latest')) return json({ tag_name: 'v1', name: 'One' })
    if (url.includes('/commits/')) return new Response(COMMIT, { status: 200 })
    return new Response('', { status: 404 })
  })
  await assert.rejects(noBuild.download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'no-build')
  const limit = createGitHub(async () => new Response('', { status: 429 }))
  await assert.rejects(limit.download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'limit')
  const offline = createGitHub(async () => { throw new Error('down') })
  await assert.rejects(offline.download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'offline')
  const badCommit = createGitHub(async (url) => {
    if (url.endsWith('/releases/latest')) return json({ tag_name: 'v1' })
    return new Response('not-a-sha', { status: 200 })
  })
  await assert.rejects(badCommit.download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'failed')
  await assert.rejects(createGitHub(async () => new Response('')).download('../evil/repo'),
    (err: unknown) => err instanceof GitHubError && err.code === 'failed')
})

test('download reads the main branch when the API has no requests left for this connection', async () => {
  for (const refused of ['/releases/latest', '/commits/']) {
    const calls: string[] = []
    const gh = createGitHub(async (url) => {
      calls.push(url)
      if (url.includes(refused)) return new Response('', { status: 403 })
      if (url.endsWith('/releases/latest')) return json({ tag_name: 'v1' })
      return new Response('{}', { status: 200 })
    })
    const got = await gh.download('a/b')
    assert.equal(calls.at(-1), 'https://raw.githubusercontent.com/a/b/HEAD/build/almanac.json')
    assert.equal(got.version, null)
    assert.equal(new TextDecoder().decode(got.bytes), '{}')
  }
})

test('download cancels a build stream past 100 MiB', async () => {
  let cancelled = false
  const fakeBody = {
    getReader() {
      let sent = false
      return {
        async read() {
          if (sent) return { done: true, value: undefined }
          sent = true
          return { done: false, value: { byteLength: LIMITS.build + 1 } as Uint8Array }
        },
        async cancel() { cancelled = true },
      }
    },
  }
  const fake = {
    status: 200,
    ok: true,
    headers: { get: () => null },
    body: fakeBody,
  } as unknown as Response
  const fetch: FetchLike = async (url) => {
    if (url.endsWith('/releases/latest')) return json({ tag_name: 'v1' })
    if (url.includes('/commits/')) return new Response(COMMIT, { status: 200 })
    return fake
  }
  await assert.rejects(createGitHub(fetch).download('a/b'), (err: unknown) => err instanceof GitHubError && err.code === 'too-large')
  assert.equal(cancelled, true)
})

test('a repository is unlisted when it has a release and lacks the topic', async () => {
  const at = (topics: string[], release: number): FetchLike => async (url) => (
    new URL(url).pathname.endsWith('/releases/latest') ? json({ tag_name: 'v1.0' }, release) : json({ topics })
  )
  const asked: string[] = []
  const listen: FetchLike = async (url) => { asked.push(url); return at([], 200)(url) }
  assert.equal(await createGitHub(listen).unlisted('a/b'), true)
  assert.ok(asked.length === 2 && asked.every((url) => /\?t=\d+$/.test(url)), 'each reading has an address of its own')
  assert.equal(await createGitHub(at([TOPIC], 200)).unlisted('a/b'), false)
  assert.equal(await createGitHub(at([], 404)).unlisted('a/b'), false)
  assert.equal(await createGitHub(async () => json({}, 404)).unlisted('a/b'), false)
  await assert.rejects(createGitHub(async () => json({}, 403)).unlisted('a/b'), GitHubError)
})
