// The editor's language: English alone. A preference kept in localStorage under `fr-lang`; the language in force carries its
// texts, and another language would load its table from its own chunk and be remembered, as the game does. `applyTexts` puts
// the texts in force synchronously, so t() reads the language in force; a key a language lacks falls back to English.
import { en } from './en.ts'

export type Lang = 'en'

/** The languages the editor speaks, each in its own name. */
export const LANGS: readonly { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
]

export const LANG_KEY = 'fr-lang'
export const DEFAULT_LANG: Lang = 'en'

/** One language's texts: its copy table (a key it lacks falls back to English). */
export interface Texts {
  table: Partial<Record<string, string>>
}

/** The kept language when it is one of LANGS, else the first device language whose primary subtag is one of LANGS, else English. */
export function pickLang(kept: string | null, device: readonly string[]): Lang {
  if (kept !== null && LANGS.some((l) => l.id === kept)) return kept as Lang
  for (const d of device) {
    const primary = d.toLowerCase().split(/[-_]/)[0]
    const hit = LANGS.find((l) => l.id === primary)
    if (hit) return hit.id
  }
  return 'en'
}

/** English's texts. */
const EN_TEXTS: Texts = { table: en }

const loaded: Partial<Record<Lang, Texts>> = {}

/** each language's loader, one literal import each so Vite makes a chunk for every language. */
const LOADERS: Partial<Record<Lang, () => Promise<Texts>>> = {}

/** The texts of a language already loaded; English's are always loaded. */
export const loadedTexts = (lang: Lang): Texts | undefined => (lang === 'en' ? EN_TEXTS : loaded[lang])

/** The texts of `lang`, its chunk loaded on first use and remembered; English needs no load. */
export async function loadTexts(lang: Lang): Promise<Texts> {
  const ready = loadedTexts(lang)
  if (ready) return ready
  const loader = LOADERS[lang]
  if (!loader) return EN_TEXTS
  const texts = await loader()
  loaded[lang] = texts
  return texts
}

let currentLang: Lang = DEFAULT_LANG
let currentTexts: Texts = EN_TEXTS

/** The language in force, which t() reads. */
export const getLang = (): Lang => currentLang
/** The texts in force. */
export const getTexts = (): Texts => currentTexts

/** Puts a language's texts in force synchronously; in a browser `document.documentElement.lang` follows it. */
export function applyTexts(lang: Lang, texts: Texts): void {
  currentLang = lang
  currentTexts = texts
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}
