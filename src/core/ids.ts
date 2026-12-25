// Slugs and ids: Latin-folded lowercase words, with a year and a collision suffix when needed.

const SPECIAL: Readonly<Record<string, string>> = {
  'ß': 'ss', 'ẞ': 'ss', 'æ': 'ae', 'Æ': 'ae', 'œ': 'oe', 'Œ': 'oe', 'ø': 'o', 'Ø': 'o',
  'đ': 'd', 'Đ': 'd', 'ð': 'd', 'Ð': 'd', 'þ': 'th', 'Þ': 'th', 'ł': 'l', 'Ł': 'l',
  'ı': 'i', 'ħ': 'h', 'Ħ': 'h', 'ŋ': 'ng', 'Ŋ': 'ng',
}

const MAX_ID = 80

export function slugOf(name: string): string {
  const folded = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  let out = ''
  for (const ch of folded) {
    const mapped = SPECIAL[ch] ?? ch
    if (/^[a-z0-9]+$/.test(mapped)) {
      out += mapped
    } else if (out !== '' && !out.endsWith('-')) {
      out += '-'
    }
  }
  return out.replace(/-+$/, '')
}

function fitSlug(slug: string, max: number): string {
  if (max < 1) return ''
  if (slug.length <= max) return slug
  let cut = slug.slice(0, max)
  if (slug[max] !== '-' && cut.includes('-')) {
    const i = cut.lastIndexOf('-')
    if (i > 0) cut = cut.slice(0, i)
  }
  return cut.replace(/-+$/, '')
}

function makeId(slug: string, year: number | null, taken: (id: string) => boolean): string {
  if (slug === '') return ''
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : `-${n}`
    const tail = (year === null ? '' : `-${year}`) + suffix
    const part = fitSlug(slug, MAX_ID - tail.length)
    if (part === '') return ''
    const id = part + tail
    if (!taken(id)) return id
  }
}

function validYear(year: number | null | undefined): number | null {
  return typeof year === 'number' && Number.isInteger(year) ? year : null
}

export function personId(name: string, bornYear: number | null | undefined, taken: (id: string) => boolean): string {
  const slug = slugOf(name)
  const year = validYear(bornYear)
  if (slug === '' || year === null) return ''
  return makeId(slug, year, taken)
}

export function clubId(name: string, foundedYear: number | null | undefined, taken: (id: string) => boolean): string {
  const slug = slugOf(name)
  if (slug === '') return ''
  return makeId(slug, validYear(foundedYear), taken)
}
