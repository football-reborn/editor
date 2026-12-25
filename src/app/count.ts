// The anonymous count: one opening report a local calendar day and one report per export the user starts, only after Accept all and
// only on the editor's own address. The reporter takes its clock, storage, choice and send function as arguments, so the rules are
// unit-tested without a browser; the browser wrapper posts a small text/plain body and never throws, blocks or prints.
import { ONLINE, useConsent, type ConsentChoice } from './consent.ts'
import { getLang } from '../i18n/lang.ts'

export const COUNT_URL = 'https://www.footballreborn.com/count'
export const VISIT_KEY = 'fr-editor-visit'

export type Device = 'phone' | 'tablet' | 'computer'

export interface CountStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface CountHost {
  online: boolean
  choice: () => ConsentChoice | null
  storage: CountStorage | null
  send: (body: string) => Promise<boolean> | boolean
  now: () => Date
  lang: () => string
  device: () => Device
}

/** The device from the screen's smaller side and whether the pointer is coarse. */
export function deviceOf(screen: { width: number; height: number }, coarse: boolean): Device {
  const small = Math.min(screen.width, screen.height)
  if (small < 600) return 'phone'
  if (small < 1100 && coarse) return 'tablet'
  return 'computer'
}

/** The local calendar day as YYYY-MM-DD. */
export function dayString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** The opening report: the language, the device kind and whether this device never reported before. */
export function visitBody(lang: string, device: Device, fresh: boolean): {
  app: 'editor'
  use: { lang: string; device: Device }
  new: boolean
} {
  return { app: 'editor', use: { lang, device }, new: fresh }
}

/** The export report: one export, no name and no content of the DNA bank. */
export function exportBody(): { app: 'editor'; open: false; exports: 1 } {
  return { app: 'editor', open: false, exports: 1 }
}

/** The reports over an injected host: once a day, only after all, and storage that refuses is harmless. */
export class CountReporter {
  #host: CountHost
  #busy = false

  constructor(host: CountHost) {
    this.#host = host
  }

  /** Sends the opening report once a local day when the choice is all; the day is kept only when the answer is ok. */
  async visit(): Promise<void> {
    try {
      const host = this.#host
      if (!host.online || host.choice() !== 'all' || this.#busy) return
      this.#busy = true
      try {
        const today = dayString(host.now())
        const previous = this.#read()
        if (previous === today) return
        const fresh = previous === null || previous === ''
        let ok = false
        try {
          ok = await host.send(JSON.stringify(visitBody(host.lang(), host.device(), fresh)))
        } catch {
          ok = false
        }
        if (ok && host.choice() === 'all') this.#write(today)
      } finally {
        this.#busy = false
      }
    } catch {
      // a report never reaches the page
    }
  }

  /** Sends the export report when the choice is all. */
  async exported(): Promise<void> {
    try {
      const host = this.#host
      if (!host.online || host.choice() !== 'all') return
      try {
        await host.send(JSON.stringify(exportBody()))
      } catch {
        // a report never reaches the page
      }
    } catch {
      // a report never reaches the page
    }
  }

  /** A technical-only choice clears the visit marker and sends nothing. */
  technical(): void {
    try {
      if (!this.#host.online) return
      this.#host.storage?.removeItem(VISIT_KEY)
    } catch {
      // refused storage is harmless
    }
  }

  #read(): string | null {
    try {
      return this.#host.storage?.getItem(VISIT_KEY) ?? null
    } catch {
      return null
    }
  }

  #write(day: string): void {
    try {
      this.#host.storage?.setItem(VISIT_KEY, day)
    } catch {
      // refused storage is harmless
    }
  }
}

function browserStorage(): CountStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

async function postCount(body: string): Promise<boolean> {
  try {
    const response = await fetch(COUNT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body,
      keepalive: true,
      credentials: 'omit',
      cache: 'no-store',
    })
    return response.ok
  } catch {
    return false
  }
}

function browserDevice(): Device {
  const size = typeof screen === 'undefined' ? { width: 0, height: 0 } : { width: screen.width, height: screen.height }
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  return deviceOf(size, coarse)
}

const browserCount = new CountReporter({
  online: ONLINE,
  choice: () => useConsent.getState().choice,
  storage: browserStorage(),
  send: postCount,
  now: () => new Date(),
  lang: () => getLang(),
  device: browserDevice,
})

let started = false

/** Starts the opening report for a choice already made and listens for the choice changing; only on the online address. */
export function startCount(): void {
  if (started) return
  started = true
  if (!ONLINE) return
  const choice = useConsent.getState().choice
  if (choice === 'all') void browserCount.visit()
  else if (choice === 'technical') browserCount.technical()
  useConsent.subscribe((state, previous) => {
    if (state.choice === previous.choice) return
    if (state.choice === 'all') void browserCount.visit()
    else if (state.choice === 'technical') browserCount.technical()
  })
}

/** Counts one export the user starts, when the choice is all and only on the online address. */
export function countExport(): void {
  void browserCount.exported()
}
