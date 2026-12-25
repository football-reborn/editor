// Colour values of the format: a colour is stored as #rrggbb in lower case; the text field also accepts the short form.

const HEX6 = /^#[0-9a-f]{6}$/i
const HEX3 = /^#[0-9a-f]{3}$/i

/** A colour as #rrggbb in lower case, or null when the text is not a colour. */
export function normaliseColour(input: string): string | null {
  let s = input.trim().toLowerCase()
  if (s === '') return null
  if (!s.startsWith('#')) s = `#${s}`
  if (HEX6.test(s)) return s
  if (HEX3.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`
  return null
}

/** Whether a value is a colour of the format. */
export const isColour = (v: unknown): v is string => typeof v === 'string' && HEX6.test(v)

/** A colour read from an untrusted document, or `fallback` when it is absent or malformed. */
export const colourOr = (v: unknown, fallback: string): string => {
  const c = typeof v === 'string' ? normaliseColour(v) : null
  return c ?? fallback
}
