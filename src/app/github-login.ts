// GitHub sign-in on the web: PKCE S256 with a random state kept in sessionStorage, the code exchanged by the website for a
// short-lived token kept in sessionStorage only, and the Zustand store the Export tab reads. Storage access is guarded.
import { create } from 'zustand'

import type { FetchLike } from '../core/github.ts'
import { isDoc, text } from '../core/values.ts'
import { flushDrafts } from '../stores/draft.ts'
import { GITHUB_CLIENT_ID } from './publisher.ts'

export const PENDING_KEY = 'fr-editor-github-login'
export const TOKEN_KEY = 'fr-editor-github-token'
export const TOKEN_URL = 'https://www.footballreborn.com/github/token'
export const REVOKE_URL = 'https://www.footballreborn.com/github/revoke'
export const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize'
export const API_URL = 'https://api.github.com'

export type GithubLoginStatus = 'out' | 'signing' | 'in' | 'failed'

export interface GithubLoginState {
  status: GithubLoginStatus
  login: string
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface LocationLike {
  origin: string
  hash: string
  search: string
  pathname: string
  assign(url: string): void
}

export interface HistoryLike {
  state: unknown
  replaceState(state: unknown, url: string): void
}

export interface GithubLoginDeps {
  fetch?: FetchLike
  session?: StorageLike | null
  now?: () => number
  location?: LocationLike | null
  history?: HistoryLike | null
  flush?: () => Promise<boolean>
  random?: (bytes: number) => Uint8Array
  subtle?: SubtleCrypto
  clientId?: string
  tokenUrl?: string
  revokeUrl?: string
  apiUrl?: string
  dispatchHashChange?: () => void
}

interface Resolved {
  fetch: FetchLike
  session: StorageLike | null
  now: () => number
  location: LocationLike | null
  history: HistoryLike | null
  flush: () => Promise<boolean>
  random: (bytes: number) => Uint8Array
  subtle: SubtleCrypto
  clientId: string
  tokenUrl: string
  revokeUrl: string
  apiUrl: string
  dispatchHashChange: () => void
}

interface PendingEntry {
  state: string
  verifier: string
  hash: string
}

interface TokenRecord {
  token: string
  expires: number
  login: string
}

const ENCODER = new TextEncoder()

function defaultSession(): StorageLike | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    return {
      getItem: (key) => sessionStorage.getItem(key),
      setItem: (key, value) => { sessionStorage.setItem(key, value) },
      removeItem: (key) => { sessionStorage.removeItem(key) },
    }
  } catch {
    return null
  }
}

function defaultLocation(): LocationLike | null {
  try {
    if (typeof location === 'undefined') return null
    return {
      get origin() { return location.origin },
      get hash() { return location.hash },
      get search() { return location.search },
      get pathname() { return location.pathname },
      assign(url: string) { location.assign(url) },
    }
  } catch {
    return null
  }
}

function defaultHistory(): HistoryLike | null {
  try {
    if (typeof history === 'undefined') return null
    return {
      get state() { return history.state },
      replaceState: (state: unknown, url: string) => { history.replaceState(state, '', url) },
    }
  } catch {
    return null
  }
}

function defaultRandom(bytes: number): Uint8Array {
  const out = new Uint8Array(bytes)
  globalThis.crypto.getRandomValues(out)
  return out
}

function defaultHashChange(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('hashchange'))
  } catch {
    // no window
  }
}

function resolve(deps: GithubLoginDeps = {}): Resolved {
  return {
    fetch: deps.fetch ?? ((url, init) => globalThis.fetch(url, init)),
    session: deps.session !== undefined ? deps.session : defaultSession(),
    now: deps.now ?? Date.now,
    location: deps.location !== undefined ? deps.location : defaultLocation(),
    history: deps.history !== undefined ? deps.history : defaultHistory(),
    flush: deps.flush ?? flushDrafts,
    random: deps.random ?? defaultRandom,
    subtle: deps.subtle ?? globalThis.crypto.subtle,
    clientId: deps.clientId ?? GITHUB_CLIENT_ID,
    tokenUrl: deps.tokenUrl ?? TOKEN_URL,
    revokeUrl: deps.revokeUrl ?? REVOKE_URL,
    apiUrl: deps.apiUrl ?? API_URL,
    dispatchHashChange: deps.dispatchHashChange ?? defaultHashChange,
  }
}

function readRaw(session: StorageLike | null, key: string): string | null {
  if (!session) return null
  try {
    return session.getItem(key)
  } catch {
    return null
  }
}

function writeRaw(session: StorageLike | null, key: string, value: string): boolean {
  if (!session) return false
  try {
    session.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function removeRaw(session: StorageLike | null, key: string): void {
  if (!session) return
  try {
    session.removeItem(key)
  } catch {
    // refused storage is harmless
  }
}

function readPending(session: StorageLike | null): PendingEntry | null {
  const raw = readRaw(session, PENDING_KEY)
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isDoc(value)) return null
    const state = text(value.state)
    const verifier = text(value.verifier)
    const hash = text(value.hash)
    if (state === null || verifier === null || hash === null) return null
    return { state, verifier, hash }
  } catch {
    return null
  }
}

function readToken(session: StorageLike | null, now: number): TokenRecord | null {
  const raw = readRaw(session, TOKEN_KEY)
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isDoc(value)) {
      removeRaw(session, TOKEN_KEY)
      return null
    }
    const token = text(value.token)
    const expires = typeof value.expires === 'number' && Number.isFinite(value.expires) ? value.expires : null
    const login = typeof value.login === 'string' ? value.login : ''
    if (token === null || token === '' || expires === null || expires <= now) {
      removeRaw(session, TOKEN_KEY)
      return null
    }
    return { token, expires, login }
  } catch {
    removeRaw(session, TOKEN_KEY)
    return null
  }
}

function initialState(): GithubLoginState {
  const record = readToken(defaultSession(), Date.now())
  return record ? { status: 'in', login: record.login } : { status: 'out', login: '' }
}

/** The GitHub login state the Export tab shows: signed out, signing in, signed in with the login name, or failed. */
export const useGithubLogin = create<GithubLoginState>(() => initialState())

function setState(status: GithubLoginStatus, login: string): void {
  useGithubLogin.setState({ status, login })
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The S256 code challenge of a PKCE verifier. */
export async function codeChallenge(verifier: string, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<string> {
  const digest = await subtle.digest('SHA-256', ENCODER.encode(verifier))
  return base64Url(new Uint8Array(digest))
}

/** GitHub's authorization address with the PKCE challenge and state. */
export function authorizeUrl(params: { clientId: string; redirectUri: string; state: string; challenge: string }): string {
  const url = new URL(AUTHORIZE_URL)
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('state', params.state)
  url.searchParams.set('code_challenge', params.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

function okOf(res: Response): boolean {
  return typeof res.ok === 'boolean' ? res.ok : res.status >= 200 && res.status < 300
}

async function exchange(d: Resolved, code: string, verifier: string): Promise<void> {
  try {
    const res = await d.fetch(d.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ code, verifier }),
      credentials: 'omit',
      cache: 'no-store',
    })
    if (!okOf(res)) throw new Error('token exchange failed')
    let data: unknown
    try {
      data = await res.json()
    } catch {
      throw new Error('token exchange sent invalid JSON')
    }
    if (!isDoc(data)) throw new Error('token exchange sent an unexpected answer')
    const token = text(data.token)
    const rawExpires = data.expires
    const expires = typeof rawExpires === 'number'
      ? rawExpires
      : typeof rawExpires === 'string' && /^\d+$/.test(rawExpires) ? Number(rawExpires) : null
    if (token === null || token === '' || expires === null || !Number.isFinite(expires) || expires <= 0) {
      throw new Error('token exchange sent no token')
    }
    const expiresAt = d.now() + expires * 1000
    if (!writeRaw(d.session, TOKEN_KEY, JSON.stringify({ token, expires: expiresAt, login: '' }))) {
      throw new Error('session storage refused the token')
    }
    let login = ''
    try {
      const userRes = await d.fetch(`${d.apiUrl}/user`, {
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (userRes.status === 401) {
        removeRaw(d.session, TOKEN_KEY)
        setState('out', '')
        return
      }
      if (okOf(userRes)) {
        try {
          const user: unknown = await userRes.json()
          if (isDoc(user)) login = text(user.login) ?? ''
        } catch {
          // the login name is optional
        }
      }
    } catch {
      // the token is still valid without the login name
    }
    writeRaw(d.session, TOKEN_KEY, JSON.stringify({ token, expires: expiresAt, login }))
    setState('in', login)
  } catch {
    removeRaw(d.session, TOKEN_KEY)
    setState('failed', '')
  }
}

/** Flushes drafts, stores the PKCE verifier and state, and sends the page to GitHub's authorization address. */
export async function signIn(deps: GithubLoginDeps = {}): Promise<boolean> {
  const d = resolve(deps)
  if (d.clientId === '') return false
  let flushed = false
  try {
    flushed = await d.flush()
  } catch {
    flushed = false
  }
  if (!flushed) return false
  const location = d.location
  if (!location) return false
  const state = base64Url(d.random(32))
  const verifier = base64Url(d.random(48))
  let challenge: string
  try {
    challenge = await codeChallenge(verifier, d.subtle)
  } catch {
    setState('failed', '')
    return false
  }
  const entry: PendingEntry = { state, verifier, hash: location.hash }
  if (!writeRaw(d.session, PENDING_KEY, JSON.stringify(entry))) {
    setState('failed', '')
    return false
  }
  setState('signing', '')
  location.assign(authorizeUrl({
    clientId: d.clientId,
    redirectUri: `${location.origin}/`,
    state,
    challenge,
  }))
  return true
}

/** Handles GitHub's redirect: cleans the address at once, checks the state and exchanges the code in the background. */
export function finishSignIn(deps: GithubLoginDeps = {}): void {
  const d = resolve(deps)
  if (d.clientId === '') return
  const location = d.location
  if (!location) return
  const params = new URLSearchParams(location.search)
  const state = params.get('state')
  if (state === null) return
  const code = params.get('code')
  const error = params.get('error')
  if (code === null && error === null) return
  const entry = readPending(d.session)
  removeRaw(d.session, PENDING_KEY)
  const previousHash = location.hash
  const restoredHash = entry?.hash ?? previousHash
  if (d.history) {
    try {
      d.history.replaceState(d.history.state, `${location.pathname}${restoredHash}`)
    } catch {
      // no history
    }
  }
  if (restoredHash !== previousHash) {
    try {
      d.dispatchHashChange()
    } catch {
      // no window
    }
  }
  if (entry === null || entry.state !== state || code === null || code === '') {
    setState('failed', '')
    return
  }
  setState('signing', '')
  void exchange(d, code, entry.verifier)
}

/** The current token when it has not expired; an expired or missing token counts as signed out. */
export function githubToken(deps: GithubLoginDeps = {}): string | null {
  const d = resolve(deps)
  const record = readToken(d.session, d.now())
  if (record === null) {
    if (useGithubLogin.getState().status === 'in') setState('out', '')
    return null
  }
  const current = useGithubLogin.getState()
  if (current.status !== 'in' || current.login !== record.login) setState('in', record.login)
  return record.token
}

/** Clears the token at once, then asks the website to revoke it, ignoring failures. */
export async function signOut(deps: GithubLoginDeps = {}): Promise<void> {
  const d = resolve(deps)
  const record = readToken(d.session, d.now())
  const token = record?.token ?? null
  removeRaw(d.session, TOKEN_KEY)
  setState('out', '')
  if (token === null) return
  try {
    await d.fetch(d.revokeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ token }),
      credentials: 'omit',
      cache: 'no-store',
      keepalive: true,
    })
  } catch {
    // revoking is best-effort
  }
}
