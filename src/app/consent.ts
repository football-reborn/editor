// The cookie choice shared by the website, the game and the editor: the `fr-consent` cookie, read at load and written again so its
// year restarts, and the small store the notice and Start's footer read. Only the real editor address asks or writes it.
import { create } from 'zustand'

export const CONSENT_COOKIE = 'fr-consent'
export const CONSENT_AGE = 31536000

export type ConsentChoice = 'all' | 'technical'

/** True only on the editor's own address: a local build or a fork asks nothing and writes nothing. */
export const ONLINE: boolean = typeof location !== 'undefined' && location.hostname === 'editor.footballreborn.com'

/** The choice in a cookie string, or null when it is missing or names another value. */
export function parseConsent(cookie: string): ConsentChoice | null {
  for (const part of cookie.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== CONSENT_COOKIE) continue
    const value = part.slice(eq + 1).trim()
    return value === 'all' || value === 'technical' ? value : null
  }
  return null
}

/** The exact `fr-consent` cookie of a choice, shared with www and play under footballreborn.com. */
export function consentCookie(value: ConsentChoice): string {
  return `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${CONSENT_AGE}; SameSite=Lax; Domain=footballreborn.com; Secure`
}

interface ConsentState {
  choice: ConsentChoice | null
  open: boolean
  choose: (value: ConsentChoice) => void
  openSettings: () => void
}

function initialConsent(): { choice: ConsentChoice | null; open: boolean } {
  if (!ONLINE || typeof document === 'undefined') return { choice: null, open: false }
  const choice = parseConsent(document.cookie)
  if (choice !== null) document.cookie = consentCookie(choice)
  return { choice, open: choice === null }
}

const start = initialConsent()

/** The choice and whether the notice is open; a choice writes the cookie and closes the notice. */
export const useConsent = create<ConsentState>((set) => ({
  ...start,
  choose: (value) => {
    if (!ONLINE || typeof document === 'undefined') return
    document.cookie = consentCookie(value)
    set({ choice: value, open: false })
  },
  openSettings: () => {
    if (ONLINE) set({ open: true })
  },
}))
