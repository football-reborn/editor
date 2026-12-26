import test from 'node:test'
import assert from 'node:assert/strict'

import {
  PENDING_KEY, TOKEN_KEY, TOKEN_URL, REVOKE_URL, authorizeUrl, codeChallenge, finishSignIn, githubToken,
  signIn, signOut, useGithubLogin, type HistoryLike, type LocationLike, type StorageLike,
} from '../src/app/github-login.ts'
import type { FetchLike } from '../src/core/github.ts'

class MemorySession implements StorageLike {
  map = new Map<string, string>()
  getItem(key: string): string | null { return this.map.has(key) ? this.map.get(key)! : null }
  setItem(key: string, value: string): void { this.map.set(key, value) }
  removeItem(key: string): void { this.map.delete(key) }
}

interface FakeLocation extends LocationLike {
  assigned: string[]
}

function fakeLocation(over: Partial<LocationLike> = {}): FakeLocation {
  const assigned: string[] = []
  const location: FakeLocation = {
    origin: 'https://editor.footballreborn.com',
    hash: '#/a/bank/export',
    search: '',
    pathname: '/',
    assigned,
    assign(url: string) { assigned.push(url) },
    ...over,
  }
  return location
}

interface FakeHistory extends HistoryLike {
  calls: { state: unknown; url: string }[]
}

function fakeHistory(state: unknown = null): FakeHistory {
  const calls: { state: unknown; url: string }[] = []
  const history: FakeHistory = {
    state,
    calls,
    replaceState(next: unknown, url: string) {
      history.state = next
      calls.push({ state: next, url })
    },
  }
  return history
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

async function until(check: () => boolean, timeout = 2000): Promise<void> {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error('timed out')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

test('codeChallenge is PKCE S256', async () => {
  assert.equal(
    await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  )
})

test('authorizeUrl carries the client, redirect, state and S256 challenge', () => {
  const url = new URL(authorizeUrl({
    clientId: 'client', redirectUri: 'https://editor.footballreborn.com/', state: 'st', challenge: 'ch',
  }))
  assert.equal(url.origin + url.pathname, 'https://github.com/login/oauth/authorize')
  assert.equal(url.searchParams.get('client_id'), 'client')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://editor.footballreborn.com/')
  assert.equal(url.searchParams.get('state'), 'st')
  assert.equal(url.searchParams.get('code_challenge'), 'ch')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
})

test('signIn flushes first and stays when the flush fails', async () => {
  useGithubLogin.setState({ status: 'out', login: '' })
  const session = new MemorySession()
  const location = fakeLocation()
  let flushed = 0
  const ok = await signIn({
    session, location, flush: async () => { flushed++; return false }, clientId: 'client',
  })
  assert.equal(ok, false)
  assert.equal(flushed, 1)
  assert.equal(session.getItem(PENDING_KEY), null)
  assert.equal(location.assigned.length, 0)
  assert.equal(useGithubLogin.getState().status, 'out')
})

test('signIn stores state, verifier and hash in sessionStorage and goes to GitHub', async () => {
  useGithubLogin.setState({ status: 'out', login: '' })
  const session = new MemorySession()
  const location = fakeLocation({ hash: '#/a/bank/export' })
  const steps: string[] = []
  const ok = await signIn({
    session,
    location,
    clientId: 'client',
    flush: async () => { steps.push('flush'); return true },
  })
  steps.push('assigned')
  assert.equal(ok, true)
  assert.equal(steps[0], 'flush')
  const pending = JSON.parse(session.getItem(PENDING_KEY)!) as { state: string; verifier: string; hash: string }
  assert.equal(pending.hash, '#/a/bank/export')
  assert.ok(pending.state.length > 20)
  assert.ok(pending.verifier.length >= 43)
  assert.equal(location.assigned.length, 1)
  const url = new URL(location.assigned[0]!)
  assert.equal(url.searchParams.get('client_id'), 'client')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://editor.footballreborn.com/')
  assert.equal(url.searchParams.get('state'), pending.state)
  assert.equal(url.searchParams.get('code_challenge'), await codeChallenge(pending.verifier))
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(useGithubLogin.getState().status, 'signing')
})

test('finishSignIn cleans the address, exchanges once and keeps the token in sessionStorage only', async () => {
  useGithubLogin.setState({ status: 'out', login: '' })
  const session = new MemorySession()
  session.setItem(PENDING_KEY, JSON.stringify({ state: 'st', verifier: 'ver', hash: '#/a/bank/export' }))
  const location = fakeLocation({ search: '?state=st&code=abc', hash: '#/' })
  const history = fakeHistory({ nav: 1 })
  let hashChanges = 0
  const calls: { url: string; init?: RequestInit }[] = []
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init })
    if (url === TOKEN_URL) return json({ token: 'secret-token', expires: 3600 })
    if (url === 'https://api.github.com/user') return json({ login: 'octo' })
    return new Response('', { status: 404 })
  }
  finishSignIn({
    clientId: 'client', session, location, history, fetch, now: () => 1_000_000,
    dispatchHashChange: () => { hashChanges++ },
  })
  assert.equal(session.getItem(PENDING_KEY), null)
  assert.deepEqual(history.calls, [{ state: { nav: 1 }, url: '/#/a/bank/export' }])
  assert.equal(hashChanges, 1)
  assert.equal(useGithubLogin.getState().status, 'signing')
  await until(() => useGithubLogin.getState().status === 'in')
  assert.deepEqual(useGithubLogin.getState(), { status: 'in', login: 'octo' })
  assert.equal(calls.length, 2)
  assert.equal(calls[0]!.url, TOKEN_URL)
  assert.equal(calls[0]!.init?.method, 'POST')
  assert.equal((calls[0]!.init?.headers as Record<string, string>)['Content-Type'], 'text/plain')
  assert.deepEqual(JSON.parse(String(calls[0]!.init?.body)), { code: 'abc', verifier: 'ver' })
  assert.equal(calls[1]!.url, 'https://api.github.com/user')
  assert.equal((calls[1]!.init?.headers as Record<string, string>).Authorization, 'Bearer secret-token')
  assert.deepEqual(JSON.parse(session.getItem(TOKEN_KEY)!), {
    token: 'secret-token', expires: 1_000_000 + 3600 * 1000, login: 'octo',
  })
  assert.equal(githubToken({ session, now: () => 1_000_000 }), 'secret-token')
  assert.equal(JSON.stringify(location).includes('secret-token'), false)
})

test('finishSignIn never exchanges a missing or different state', () => {
  useGithubLogin.setState({ status: 'out', login: '' })
  for (const stored of [
    { state: 'expected', verifier: 'ver', hash: '#/a/bank/export' },
    null,
  ]) {
    useGithubLogin.setState({ status: 'out', login: '' })
    const session = new MemorySession()
    if (stored) session.setItem(PENDING_KEY, JSON.stringify(stored))
    const location = fakeLocation({ search: '?state=other&code=abc', hash: '#/' })
    const history = fakeHistory(null)
    let hashChanges = 0
    let requests = 0
    const fetch: FetchLike = async () => { requests++; return json({}) }
    finishSignIn({
      clientId: 'client', session, location, history, fetch, dispatchHashChange: () => { hashChanges++ },
    })
    assert.equal(requests, 0)
    assert.equal(session.getItem(PENDING_KEY), null)
    assert.equal(session.getItem(TOKEN_KEY), null)
    assert.equal(history.calls[0]!.url, stored ? '/#/a/bank/export' : '/#/')
    assert.equal(hashChanges, stored ? 1 : 0)
    assert.equal(useGithubLogin.getState().status, 'failed')
  }
})

test('finishSignIn ignores a callback without state and an error answer makes no exchange', () => {
  useGithubLogin.setState({ status: 'out', login: '' })
  const session = new MemorySession()
  session.setItem(PENDING_KEY, JSON.stringify({ state: 'st', verifier: 'ver', hash: '#/a/bank/export' }))
  const history = fakeHistory(null)
  let requests = 0
  const fetch: FetchLike = async () => { requests++; return json({}) }
  finishSignIn({
    clientId: 'client', session, location: fakeLocation({ search: '?code=abc', hash: '#/' }), history, fetch,
    dispatchHashChange: () => {},
  })
  assert.equal(requests, 0)
  assert.equal(history.calls.length, 0)
  assert.notEqual(session.getItem(PENDING_KEY), null)

  const errorLocation = fakeLocation({ search: '?state=st&error=access_denied', hash: '#/' })
  finishSignIn({
    clientId: 'client', session, location: errorLocation, history, fetch, dispatchHashChange: () => {},
  })
  assert.equal(requests, 0)
  assert.equal(session.getItem(PENDING_KEY), null)
  assert.equal(useGithubLogin.getState().status, 'failed')
})

test('an expired token counts as signed out and a 401 from GitHub signs out', async () => {
  useGithubLogin.setState({ status: 'in', login: 'octo' })
  const session = new MemorySession()
  session.setItem(TOKEN_KEY, JSON.stringify({ token: 'old', expires: 1000, login: 'octo' }))
  assert.equal(githubToken({ session, now: () => 1000 }), null)
  assert.equal(session.getItem(TOKEN_KEY), null)
  assert.deepEqual(useGithubLogin.getState(), { status: 'out', login: '' })

  useGithubLogin.setState({ status: 'out', login: '' })
  session.setItem(PENDING_KEY, JSON.stringify({ state: 'st', verifier: 'ver', hash: '#/a/bank/export' }))
  const fetch: FetchLike = async (url) => {
    if (url === TOKEN_URL) return json({ token: 'tok', expires: 60 })
    if (url === 'https://api.github.com/user') return new Response('', { status: 401 })
    return new Response('', { status: 404 })
  }
  finishSignIn({
    clientId: 'client', session, location: fakeLocation({ search: '?state=st&code=abc', hash: '#/' }), history: fakeHistory(null),
    fetch, now: () => 1000, dispatchHashChange: () => {},
  })
  await until(() => useGithubLogin.getState().status === 'out' && session.getItem(PENDING_KEY) === null)
  assert.equal(session.getItem(TOKEN_KEY), null)
})

test('signOut clears at once and posts the token to revoke, ignoring failures', async () => {
  useGithubLogin.setState({ status: 'in', login: 'octo' })
  const session = new MemorySession()
  session.setItem(TOKEN_KEY, JSON.stringify({ token: 'tok', expires: 9999, login: 'octo' }))
  const calls: { url: string; init?: RequestInit }[] = []
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init })
    throw new Error('network down')
  }
  const done = signOut({ session, fetch, now: () => 0 })
  assert.equal(session.getItem(TOKEN_KEY), null)
  assert.deepEqual(useGithubLogin.getState(), { status: 'out', login: '' })
  await done
  assert.equal(calls.length, 1)
  assert.equal(calls[0]!.url, REVOKE_URL)
  assert.equal(calls[0]!.init?.method, 'POST')
  assert.equal((calls[0]!.init?.headers as Record<string, string>)['Content-Type'], 'text/plain')
  assert.deepEqual(JSON.parse(String(calls[0]!.init?.body)), { token: 'tok' })
})

test('a failed exchange leaves the user failed and stores no token', async () => {
  useGithubLogin.setState({ status: 'out', login: '' })
  const session = new MemorySession()
  session.setItem(PENDING_KEY, JSON.stringify({ state: 'st', verifier: 'ver', hash: '#/a/bank/export' }))
  const fetch: FetchLike = async () => new Response('', { status: 500 })
  finishSignIn({
    clientId: 'client', session, location: fakeLocation({ search: '?state=st&code=abc', hash: '#/' }), history: fakeHistory(null),
    fetch, now: () => 1000, dispatchHashChange: () => {},
  })
  await until(() => useGithubLogin.getState().status === 'failed')
  assert.equal(session.getItem(TOKEN_KEY), null)
})
