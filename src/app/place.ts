// Where the editor is: the document title of a screen, the record's name from its head or the open bank's heads, and the focus
// after each move of the navigation: the screen's main, a record's head, or the row of the list it came back to, never out of an
// open dialog and never moving the scroll.
import type { Heads } from '../core/types.ts'
import { countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import type { Folder, Nav, Screen } from './screens.ts'

const NAME_SELECTOR: Record<Folder, string> = {
  people: '#person-head-name', clubs: '#club-head-name', nations: '#nation-head-name',
}
const HEAD_SELECTOR: Record<Folder, string> = {
  people: '[data-person-head]', clubs: '[data-club-head]', nations: '[data-nation-head]',
}
const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"], dialog[open]'
const WAIT_MS = 3000

const parts = (...items: (string | null | undefined)[]): string =>
  items.filter((item): item is string => typeof item === 'string' && item.trim() !== '').join(' · ')

/** The document title of a screen: its own label, the open bank's name and the record's name when they apply. */
export function placeTitle(screen: Screen, bankName?: string | null, recordName?: string | null): string {
  const app = t('app.editor-title')
  if (screen.name === 'start') return app
  if (screen.name === 'open') return parts(t('open.title'), app)
  if (screen.name === 'almanac') return parts(t(`tab.${screen.tab}` as Key), bankName, app)
  return parts(recordName, bankName, app)
}

/** The name the record's head shows now, or null until it is drawn. */
export function recordHeadName(screen: Screen): string | null {
  if (screen.name !== 'record' || typeof document === 'undefined') return null
  const el = document.querySelector(NAME_SELECTOR[screen.tab])
  const text = el?.textContent?.trim() ?? ''
  return text === '' ? null : text
}

/** A record's name from the open bank's heads when its head is not drawn yet. */
export function recordStoredName(screen: Screen, heads: Heads | null): string | null {
  if (screen.name !== 'record') return null
  if (screen.tab === 'nations') return countryName(screen.id)
  if (heads === null) return null
  if (screen.tab === 'people') return heads.people.find((head) => head.id === screen.id)?.name ?? null
  return heads.clubs.find((head) => head.id === screen.id)?.name ?? null
}

/** Keeps document.title on the screen, the open bank and the record's shown name, following a rename while it is open. */
export function placeDocumentTitle(screen: Screen, bankName: string | null, storedName: string | null): () => void {
  if (typeof document === 'undefined') return () => {}
  let observer: MutationObserver | null = null
  const apply = () => {
    const recordName = screen.name === 'record' ? recordHeadName(screen) ?? storedName : null
    document.title = placeTitle(screen, bankName, recordName)
  }
  const watchHead = (el: Element) => {
    observer?.disconnect()
    observer = new MutationObserver(apply)
    observer.observe(el, { childList: true, characterData: true, subtree: true })
  }
  apply()
  if (screen.name === 'record') {
    const head = document.querySelector(NAME_SELECTOR[screen.tab])
    if (head) watchHead(head)
    else {
      observer = new MutationObserver(() => {
        const found = document.querySelector(NAME_SELECTOR[screen.tab])
        if (found) watchHead(found)
        apply()
      })
      observer.observe(document.body, { childList: true, subtree: true })
    }
  }
  return () => { observer?.disconnect() }
}

const hasDialog = (): boolean => document.querySelector(DIALOG_SELECTOR) !== null

const lostFocus = (): boolean => {
  const active = document.activeElement
  return !active || active === document.body || active === document.documentElement || !active.isConnected
}

const focusEl = (el: HTMLElement): void => {
  if (hasDialog()) return
  el.focus({ preventScroll: true })
}

/** Waits for a value to appear, up to WAIT_MS, ending at once on user input, a dialog, or another element taking the focus. */
function waitFor<T>(read: () => T | null, found: (value: T) => void, stopOnFocus: boolean): () => void {
  let done = false
  let timer = 0
  let observer: MutationObserver | null = null
  const deadline = Date.now() + WAIT_MS
  const stop = () => {
    if (done) return
    done = true
    window.clearTimeout(timer)
    observer?.disconnect()
    removeEventListener('pointerdown', onInput, true)
    removeEventListener('keydown', onInput, true)
  }
  const onInput = () => stop()
  const check = () => {
    if (done) return
    if (Date.now() >= deadline || hasDialog()) { stop(); return }
    if (stopOnFocus) {
      const active = document.activeElement
      if (active && active !== document.body && active !== document.documentElement && active.isConnected) { stop(); return }
    }
    const value = read()
    if (value !== null) { stop(); found(value); return }
  }
  const tick = () => {
    check()
    if (!done) timer = window.setTimeout(tick, 50)
  }
  addEventListener('pointerdown', onInput, true)
  addEventListener('keydown', onInput, true)
  observer = new MutationObserver(check)
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })
  timer = window.setTimeout(tick, 50)
  check()
  return stop
}

/** Puts the record's name in the live region when the focus stayed on the list's row. */
function announceRecord(screen: Screen): () => void {
  const say = (name: string) => {
    const live = document.getElementById('live')
    if (live && name.trim() !== '') live.textContent = name.trim()
  }
  const existing = recordHeadName(screen)
  if (existing) { say(existing); return () => {} }
  return waitFor(() => recordHeadName(screen), say, false)
}

/** Places the focus for a move of the navigation and returns a function that cancels its wait. */
export function placeFocus(screen: Screen, previous: Screen | null, move: Nav['move']): () => void {
  if (typeof document === 'undefined' || move.n === 0) return () => {}
  if (!lostFocus()) {
    return screen.name === 'record' ? announceRecord(screen) : () => {}
  }
  if (hasDialog()) return () => {}
  const main = () => document.querySelector<HTMLElement>('main')
  const goMain = () => { const el = main(); if (el) focusEl(el) }
  if (screen.name === 'record') {
    if (screen.at !== undefined) return () => {}
    return waitFor(
      () => document.querySelector<HTMLElement>(HEAD_SELECTOR[screen.tab]),
      (el) => focusEl(el),
      true,
    )
  }
  if (move.back && previous?.name === 'record' && screen.name === 'almanac' && screen.tab === previous.tab) {
    const row = () => [...document.querySelectorAll<HTMLElement>('[data-row-id]')]
      .find((el) => el.dataset.rowId === previous.id) ?? null
    // a long list draws the row only after its scroll is back: the screen's main holds the focus until then
    if (row() === null) goMain()
    return waitFor(row, focusEl, false)
  }
  goMain()
  return () => {}
}
