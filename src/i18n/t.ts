// t(), the number formats and the date-and-time format. English alone; another language adds its table in lang.ts.
import { en, type Key } from './en.ts'
import { getLang, getTexts, type Lang } from './lang.ts'

export type Params = Record<string, string | number>

/** The English catalogue: en.ts. */
const EN_TABLE: Record<string, string> = en

/** True when the English catalogue holds `key`. */
export const hasCopy = (key: string): boolean => key in EN_TABLE

interface NumberFormat {
  decimal: string
  thousands: string
}

/** the decimal mark and the thousands mark of each language. */
const NUMBER_FORMATS: Record<Lang, NumberFormat> = {
  en: { decimal: '.', thousands: ',' },
}

const numberFormat = (): NumberFormat => NUMBER_FORMATS[getLang()]

/** the decimal mark of the language in force. */
export const decimalMark = (): string => numberFormat().decimal

/** a number with `digits` decimals, written with the language's decimal mark. */
export const formatFixed = (n: number, digits: number): string => n.toFixed(digits).replace('.', decimalMark())

/** a number as String gives it, written with the language's decimal mark. */
export const formatDecimal = (n: number): string => String(n).replace('.', decimalMark())

/** a count with the language's thousands separator. */
export const formatCount = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, numberFormat().thousands)

/** The copy of `key` in the language in force, else in English (a key a language lacks falls back to English). */
const lookup = (key: string): string | undefined => {
  const own = getTexts().table[key]
  return own !== undefined ? own : EN_TABLE[key]
}

/** the plural form of `count`. */
const pluralForm = (count: unknown): 'one' | 'other' => (count === 1 ? 'one' : 'other')

/** The copy of `key` with each `{name}` replaced; a key with `.one`/`.other` forms picks by `params.count`. */
export function t(key: Key | PluralBase, params: Params = {}): string {
  let text = lookup(key)
  if (text === undefined) text = lookup(`${key}.${pluralForm(params.count)}`)
  if (text === undefined) throw new Error(`i18n: no copy for ${key}`)
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in params)) return `{${name}}`
    const value = params[name]
    return typeof value === 'number' ? formatDecimal(value) : String(value)
  })
}

/** The keys that exist only as `.one`/`.other` pairs, named without the form. */
type PluralBase = { [K in Key]: K extends `${infer B}.one` ? B : never }[Key]

const DATE = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })
const DATE_TIME = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** A date as the language in force writes it, `2 Jan 2026`. */
export const formatDate = (d: Date | number): string => DATE.format(d)

/** A date and time as the language in force writes it, `2 Jan 2026, 03:04`. */
export const formatDateTime = (d: Date | number): string => DATE_TIME.format(d)

/** The code of a position or slot in the language in force; an id the catalogue lacks is returned as it is. */
export function positionCode(id: string): string {
  const key = `position.${id}` as Key
  return hasCopy(key) ? t(`position.${id}` as Key) : id
}

/** The label of a sub-attribute; a key the catalogue lacks is returned as it is. */
export function attrLabel(id: string): string {
  const key = `attr.${id}` as Key
  return hasCopy(key) ? t(`attr.${id}` as Key) : id
}

/** The label of a category; a key the catalogue lacks is returned as it is. */
export function catLabel(id: string): string {
  const key = `cat.${id}` as Key
  return hasCopy(key) ? t(`cat.${id}` as Key) : id
}

/** A star value 0.5…7.0 as seven glyphs (★ lit, ⯪ half, ☆ empty) and its accessible label. */
export function formatStars(s: number): { text: string; label: string } {
  const whole = Math.floor(s), half = s - whole >= 0.5 ? 1 : 0
  const text = '★'.repeat(whole) + (half ? '⯪' : '') + '☆'.repeat(Math.max(0, 7 - whole - half))
  return { text, label: t('stars.label', { stars: formatDecimal(s) }) }
}
