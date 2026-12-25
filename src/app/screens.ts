// The editor's screens and navigation over the address's hash: #/ is the list, #/a/<key>/<tab> an almanac's tab, and
// #/a/<key>/<people|clubs|nations>/<encoded id> a record with an optional ?at=<encoded JSON pointer>. Parsing and building are
// pure; an unknown address goes to the list. The stack keeps the scroll each screen was left at, and the last move, for the
// shell's one scroll rule (scroll.ts). Browser Back, reload and links work through the address.
import { create } from 'zustand'

import { scrollNow, toTop } from './scroll.ts'

export const TABS = ['people', 'clubs', 'nations', 'almanac', 'check', 'export'] as const
export type Tab = (typeof TABS)[number]

export const FOLDERS = ['people', 'clubs', 'nations'] as const
export type Folder = (typeof FOLDERS)[number]

export type Screen =
  | { name: 'start' }
  | { name: 'open' }
  | { name: 'almanac'; key: string; tab: Tab }
  | { name: 'record'; key: string; tab: Folder; id: string; at?: string }

export const START: Screen = { name: 'start' }

const isTab = (s: string): s is Tab => (TABS as readonly string[]).includes(s)
const isFolder = (s: string): s is Folder => (FOLDERS as readonly string[]).includes(s)

const isScreen = (v: unknown): v is Screen => {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  if (o.name === 'start') return true
  if (o.name === 'open') return true
  if (typeof o.key !== 'string' || o.key === '') return false
  if (o.name === 'almanac') return typeof o.tab === 'string' && isTab(o.tab)
  if (o.name === 'record') {
    return typeof o.tab === 'string' && isFolder(o.tab) && typeof o.id === 'string' && o.id !== ''
      && (o.at === undefined || typeof o.at === 'string')
  }
  return false
}

/** The address of a screen, `#/` for the list. */
export function addressOf(screen: Screen): string {
  if (screen.name === 'start') return '#/'
  if (screen.name === 'open') return '#/open'
  const key = encodeURIComponent(screen.key)
  if (screen.name === 'almanac') return `#/a/${key}/${screen.tab}`
  const base = `#/a/${key}/${screen.tab}/${encodeURIComponent(screen.id)}`
  return screen.at === undefined ? base : `${base}?at=${encodeURIComponent(screen.at)}`
}

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

/** The screen an address names; an unknown address is the list. */
export function parseAddress(address: string): Screen {
  let raw = address.trim()
  if (raw.startsWith('#')) raw = raw.slice(1)
  const queryAt = raw.indexOf('?')
  const path = queryAt >= 0 ? raw.slice(0, queryAt) : raw
  const query = queryAt >= 0 ? raw.slice(queryAt + 1) : ''
  if (path === '' || path === '/') return START
  if (!path.startsWith('/')) return START
  const parts = path.slice(1).split('/')
  if (parts[0] === 'open') return parts.length === 1 && query === '' ? { name: 'open' } : START
  if (parts[0] !== 'a' || parts.length < 3 || parts.length > 4) return START
  const key = decode(parts[1]!)
  if (key === null || key === '') return START
  if (parts.length === 3) {
    if (query !== '') return START
    const tab = parts[2]!
    return isTab(tab) ? { name: 'almanac', key, tab } : START
  }
  const folder = parts[2]!
  if (!isFolder(folder)) return START
  const id = decode(parts[3]!)
  if (id === null || id === '') return START
  if (query === '') return { name: 'record', key, tab: folder, id }
  const pairs = query.split('&')
  if (pairs.length !== 1 || !pairs[0]!.startsWith('at=')) return START
  const at = decode(pairs[0]!.slice(3))
  return at === null ? START : { name: 'record', key, tab: folder, id, at }
}

export interface Nav {
  stack: Screen[]
  /** the window's scroll each screen of the stack was left at, the top's own entry unused; Back returns to it. */
  ys: number[]
  /** the last move, which the app shell places the scroll after: a screen opened (its top or anchor), or Back to `y`. */
  move: { n: number; back: boolean; y: number }
  push(s: Screen): void
  back(): void
  reset(s: Screen): void
}

interface StoredNav {
  stack: Screen[]
  ys: number[]
  entry: number
}

const NAV_KEY = 'editorNav'
let entry = 0

function stored(state: unknown): StoredNav | null {
  if (!state || typeof state !== 'object') return null
  const nav = (state as Record<string, unknown>)[NAV_KEY]
  if (!nav || typeof nav !== 'object') return null
  const { stack, ys, entry: n } = nav as { stack?: unknown; ys?: unknown; entry?: unknown }
  if (!Array.isArray(stack) || !Array.isArray(ys) || stack.length === 0 || stack.length !== ys.length) return null
  if (!stack.every(isScreen) || !ys.every((y) => typeof y === 'number') || typeof n !== 'number') return null
  return { stack: stack as Screen[], ys: ys as number[], entry: n }
}

function replaceState(nav: StoredNav, url?: string): void {
  if (typeof history === 'undefined') return
  try {
    history.replaceState({ [NAV_KEY]: nav }, '', url ?? (typeof location === 'undefined' ? undefined : location.href))
  } catch {
    // no history
  }
}

function pushState(nav: StoredNav, url: string): void {
  if (typeof history === 'undefined') return
  try {
    history.pushState({ [NAV_KEY]: nav }, '', url)
  } catch {
    // no history
  }
}

function initialState(): StoredNav {
  const parsed = typeof location === 'undefined' ? START : parseAddress(location.hash)
  const saved = typeof history === 'undefined' ? null : stored(history.state)
  const same = saved !== null && addressOf(saved.stack[saved.stack.length - 1]!) === addressOf(parsed)
  const stack = saved !== null && same ? saved.stack : [parsed]
  const ys = saved !== null && same ? saved.ys : [0]
  entry = saved?.entry ?? 0
  const state: StoredNav = { stack, ys, entry }
  if (typeof history !== 'undefined' && typeof location !== 'undefined') replaceState(state, addressOf(parsed))
  return state
}

const INITIAL = initialState()

export const useNav = create<Nav>((set, get) => ({
  stack: INITIAL.stack,
  ys: INITIAL.ys,
  move: { n: 0, back: false, y: 0 },
  push: (s) => {
    const y = scrollNow()
    toTop()
    const prev = get()
    replaceState({ stack: prev.stack, ys: [...prev.ys.slice(0, -1), y], entry })
    entry += 1
    const next: StoredNav = { stack: [...prev.stack, s], ys: [...prev.ys.slice(0, -1), y, 0], entry }
    pushState(next, addressOf(s))
    set({ stack: next.stack, ys: next.ys, move: { n: prev.move.n + 1, back: false, y: 0 } })
  },
  back: () => {
    const prev = get()
    if (prev.stack.length <= 1) return
    if (typeof history !== 'undefined' && typeof location !== 'undefined') {
      try {
        history.back()
        return
      } catch {
        // no history
      }
    }
    const stack = prev.stack.slice(0, -1)
    const ys = prev.ys.slice(0, -1)
    set({ stack, ys, move: { n: prev.move.n + 1, back: true, y: ys[ys.length - 1] ?? 0 } })
  },
  reset: (s) => {
    const y = scrollNow()
    toTop()
    const prev = get()
    replaceState({ stack: prev.stack, ys: [...prev.ys.slice(0, -1), y], entry })
    entry += 1
    const next: StoredNav = { stack: [s], ys: [0], entry }
    pushState(next, addressOf(s))
    set({ stack: next.stack, ys: next.ys, move: { n: prev.move.n + 1, back: false, y: 0 } })
  },
}))

export const currentScreen = (n: Nav): Screen => n.stack[n.stack.length - 1]!

/** The address moved (a link, Back, Forward or a manual hash edit): follow it and place the scroll. */
function syncFromLocation(): void {
  if (typeof location === 'undefined') return
  const screen = parseAddress(location.hash)
  const prev = useNav.getState()
  if (addressOf(currentScreen(prev)) === addressOf(screen)) return
  const saved = typeof history === 'undefined' ? null : stored(history.state)
  const matches = saved !== null && addressOf(saved.stack[saved.stack.length - 1]!) === addressOf(screen)
  const stack = matches ? saved.stack : [screen]
  const ys = matches ? saved.ys : [0]
  const nextEntry = matches ? saved.entry : entry + 1
  const back = nextEntry < entry
  entry = nextEntry
  const y = back ? (ys[ys.length - 1] ?? 0) : 0
  useNav.setState({ stack, ys, move: { n: prev.move.n + 1, back, y } })
  if (!matches) replaceState({ stack, ys, entry }, addressOf(screen))
}

if (typeof window !== 'undefined') {
  addEventListener('popstate', syncFromLocation)
  addEventListener('hashchange', syncFromLocation)
}
