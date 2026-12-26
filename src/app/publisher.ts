// what Start's footer says about the editor: its version and build (written in by vite.config.ts at build time), the Licences
// page the build serves at /licences.html, the game's address when VITE_GAME_URL names one, and GitHub sign-in's two values.
/** package.json's version and the build's short commit, date and number; outside a Vite build (Node's tests) none is known. */
export const GAME_VERSION: string = typeof __GAME_VERSION__ === 'string' ? __GAME_VERSION__ : ''
export const GAME_BUILD: { commit: string; date: string; build: number } =
  typeof __GAME_BUILD__ === 'object' ? __GAME_BUILD__ : { commit: '', date: '', build: 0 }

// the address without .html, as the build's hosts serve it (Cloudflare Pages answers /licences.html with a redirect to it).
export const LICENCES_URL = '/licences'

/** The game's address, when the build names one. */
export const GAME_URL: string = typeof import.meta.env?.VITE_GAME_URL === 'string' ? import.meta.env.VITE_GAME_URL : ''

/** The GitHub OAuth app's client id, when the build names one. */
export const GITHUB_CLIENT_ID: string = typeof import.meta.env?.VITE_GITHUB_CLIENT_ID === 'string' ? import.meta.env.VITE_GITHUB_CLIENT_ID : ''

/** The GitHub app's slug for its installation page, when the build names one. */
export const GITHUB_APP_SLUG: string = typeof import.meta.env?.VITE_GITHUB_APP_SLUG === 'string' ? import.meta.env.VITE_GITHUB_APP_SLUG : ''

/** Whether both GitHub values are set: without them the Export tab keeps only the manual steps. */
export const GITHUB_LOGIN: boolean = GITHUB_CLIENT_ID !== '' && GITHUB_APP_SLUG !== ''
