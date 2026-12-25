// The message to the game: opens Football Reborn in a new tab, waits for its ready message, sends the built almanac's bytes,
// and reports the handshake. The core takes the window's open, message listener, postMessage and close as arguments, so every
// rule is pure and unit-tested; the browser wrapper adds the closed-window poll and the page-leave listener.
export const GAME_URL: string = import.meta.env?.VITE_GAME_URL ?? 'https://play.footballreborn.com'
export const DEFAULT_GAME_URL = 'https://play.footballreborn.com'

const originOf = (url: string): string => {
  try {
    return new URL(url).origin
  } catch {
    return new URL(DEFAULT_GAME_URL).origin
  }
}

export const GAME_ORIGIN: string = originOf(GAME_URL)
export const PLAY_URL = `${GAME_URL}/#almanac-from-editor`

export type PlayState = 'preparing' | 'waiting' | 'sent' | 'received' | 'refused' | 'blocked' | 'closed'

export interface PlaySnapshot {
  state: PlayState
  /** The game's refusal message, at most 300 characters, or the reason a closed session stopped. */
  message: string | null
  /** True when the build itself was refused by the editor's check, so the page links to Check. */
  buildRefused: boolean
}

/** The opened tab's part the message logic uses. */
export interface PlayWindowHandle {
  readonly closed: boolean
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void
  close(): void
}

export interface PlayMessageEvent {
  origin: string
  source: unknown
  data: unknown
}

/** The window functions injected into the machine. */
export interface PlayHost {
  open(url: string, target: string): PlayWindowHandle | null
  addEventListener(type: 'message', listener: (event: PlayMessageEvent) => void): void
  removeEventListener(type: 'message', listener: (event: PlayMessageEvent) => void): void
}

export interface PlayOptions {
  name: string
  host: PlayHost
  gameUrl?: string
  onState?: (snapshot: PlaySnapshot) => void
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The pure handshake machine: one opened tab, one message listener, the build bytes kept for a second ready. */
export class PlayMachine {
  #host: PlayHost
  #origin: string
  #url: string
  #name: string
  #onState?: (snapshot: PlaySnapshot) => void
  #opened: PlayWindowHandle | null = null
  #listener: ((event: PlayMessageEvent) => void) | null = null
  #bytes: Uint8Array | null = null
  #ready = false
  #state: PlayState = 'preparing'
  #message: string | null = null
  #buildRefused = false
  #started = false
  #detached = false

  constructor(options: PlayOptions) {
    this.#host = options.host
    const gameUrl = options.gameUrl ?? GAME_URL
    this.#origin = originOf(gameUrl)
    this.#url = `${gameUrl}/#almanac-from-editor`
    this.#name = options.name
    this.#onState = options.onState
  }

  /** The state now. */
  get snapshot(): PlaySnapshot {
    return { state: this.#state, message: this.#message, buildRefused: this.#buildRefused }
  }

  /** Opens the game's tab synchronously and starts listening; null from open is a blocked tab. */
  start(): PlaySnapshot {
    if (this.#started) return this.snapshot
    this.#started = true
    let opened: PlayWindowHandle | null = null
    try {
      opened = this.#host.open(this.#url, '_blank')
    } catch {
      opened = null
    }
    if (!opened) {
      this.#set('blocked', null)
      return this.snapshot
    }
    this.#opened = opened
    this.#listener = (event) => this.receive(event)
    this.#host.addEventListener('message', this.#listener)
    if (this.#bytes) {
      if (this.#ready) this.#send()
      else this.#set('waiting', null)
    } else {
      this.#notify()
    }
    return this.snapshot
  }

  /** The built almanac's bytes, kept so a second ready gets a fresh copy. */
  setBytes(bytes: Uint8Array): void {
    if (this.#state === 'blocked' || this.#state === 'refused' || this.#state === 'closed') return
    this.#bytes = bytes
    if (!this.#opened) {
      this.#set('preparing', null)
      return
    }
    if (this.#ready) this.#send()
    else this.#set('waiting', null)
  }

  /** The editor's check refused the build: close the tab, stop listening and mark the refusal. */
  setBuildRefused(): void {
    this.#buildRefused = true
    this.#closeOpened()
    this.#detach()
    this.#set('refused', null)
  }

  /** A failure before the handshake could start: close the tab, stop listening and show the message. */
  abort(message: string | null = null): void {
    this.#closeOpened()
    this.#detach()
    this.#set('closed', message)
  }

  /** Stops listening without changing the state; the page leaving calls this. */
  dispose(): void {
    this.#detach()
  }

  /** Closes the opened tab, stops listening and moves to closed. */
  close(): void {
    this.#closeOpened()
    this.#detach()
    this.#set('closed', null)
  }

  /** Checks whether the user closed the tab; the browser wrapper calls it on a timer. */
  poll(): void {
    if (!this.#opened || this.#detached) return
    if (!this.#opened.closed) return
    this.#detach()
    this.#set('closed', null)
  }

  /** Handles one message event; wrong origin, source or version is ignored. */
  receive(event: PlayMessageEvent): void {
    if (this.#detached || !this.#opened) return
    if (event.origin !== this.#origin) return
    if (event.source !== this.#opened) return
    const data = event.data
    if (!isRecord(data) || data.v !== 1) return
    if (data.type === 'fr-almanac-ready') {
      this.#ready = true
      if (this.#bytes) this.#send()
      return
    }
    if (data.type === 'fr-almanac-received') {
      if (typeof data.ok !== 'boolean') return
      if (data.ok) {
        this.#set('received', null)
      } else {
        const message = typeof data.message === 'string' ? data.message.slice(0, 300) : ''
        this.#set('refused', message)
      }
    }
  }

  /** The same as receive, for callers that name the window event handler. */
  handleMessage(event: PlayMessageEvent): void {
    this.receive(event)
  }

  #send(): void {
    const opened = this.#opened
    const bytes = this.#bytes
    if (!opened || !bytes || this.#detached) return
    const copy = new Uint8Array(bytes).buffer
    try {
      opened.postMessage({ type: 'fr-almanac', v: 1, name: this.#name, bytes: copy }, this.#origin, [copy])
      this.#set('sent', null)
    } catch {
      this.#detach()
      this.#set('closed', null)
    }
  }

  #closeOpened(): void {
    const opened = this.#opened
    this.#opened = null
    if (!opened) return
    try {
      opened.close()
    } catch {
      // already closed
    }
  }

  #detach(): void {
    if (this.#detached) return
    this.#detached = true
    const listener = this.#listener
    this.#listener = null
    if (listener) this.#host.removeEventListener('message', listener)
  }

  #notify(): void {
    this.#onState?.(this.snapshot)
  }

  #set(state: PlayState, message: string | null): void {
    if (this.#state === state && this.#message === message) return
    this.#state = state
    this.#message = message
    this.#notify()
  }
}

/** A PlayMachine over the injected window functions. */
export function createPlayMachine(options: PlayOptions): PlayMachine {
  return new PlayMachine(options)
}

/** A browser PlayHost over the real window. */
export function browserPlayHost(): PlayHost {
  return {
    open: (url, target) => (typeof window === 'undefined' ? null : window.open(url, target) as unknown as PlayWindowHandle | null),
    addEventListener: (type, listener) => {
      if (typeof window !== 'undefined') window.addEventListener(type, listener as unknown as EventListener)
    },
    removeEventListener: (type, listener) => {
      if (typeof window !== 'undefined') window.removeEventListener(type, listener as unknown as EventListener)
    },
  }
}

export interface PlaySession {
  machine: PlayMachine
  start(): PlaySnapshot
  setBytes(bytes: Uint8Array): void
  setBuildRefused(): void
  abort(message?: string | null): void
  dispose(): void
}

/** A PlayMachine in the browser with the closed-tab poll and the page-leave listener. */
export function playInWindow(options: {
  name: string
  onState?: (snapshot: PlaySnapshot) => void
  host?: PlayHost
  gameUrl?: string
}): PlaySession {
  const machine = new PlayMachine({
    name: options.name,
    host: options.host ?? browserPlayHost(),
    gameUrl: options.gameUrl,
    onState: options.onState,
  })
  let timer: ReturnType<typeof setInterval> | null = null
  const onLeave = (): void => { machine.dispose() }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onLeave)
    timer = setInterval(() => machine.poll(), 250)
  }
  const dispose = (): void => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', onLeave)
    machine.dispose()
  }
  return {
    machine,
    start: () => machine.start(),
    setBytes: (bytes) => machine.setBytes(bytes),
    setBuildRefused: () => machine.setBuildRefused(),
    abort: (message) => machine.abort(message),
    dispose,
  }
}

/** The same as playInWindow, named after the session it returns. */
export const createPlaySession = playInWindow
