/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Football Reborn game's address, when the build names one. */
  readonly VITE_GAME_URL: string
  /** The GitHub OAuth app's client id, when the build names one. */
  readonly VITE_GITHUB_CLIENT_ID: string
  /** The GitHub app's slug for its installation page, when the build names one. */
  readonly VITE_GITHUB_APP_SLUG: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** package.json's version, written in by vite.config.ts at build time. */
declare const __GAME_VERSION__: string
/** the build's short commit and its date (YYYY-MM-DD), each '' when the build had no commit to name. The build number. */
declare const __GAME_BUILD__: { commit: string; date: string; build: number }
