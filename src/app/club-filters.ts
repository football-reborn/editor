// The clubs list's pure helpers: the folded search, the filters, the sort, the main-club player counts and the count line.
import type { ClubHead, PersonHead } from '../core/types.ts'
import { countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import { fold, type Filters } from './filters.ts'

export type ClubSort = 'name' | 'players' | 'founded'
export type ClubPlayableFilter = 'all' | 'in' | 'out'

export interface ClubFilterState {
  query: string
  country: string
  area: string
  playable: ClubPlayableFilter
  sort: ClubSort
}

export const EMPTY_CLUB_FILTERS: ClubFilterState = {
  query: '',
  country: '',
  area: '',
  playable: 'all',
  sort: 'name',
}

const folded = new WeakMap<ClubHead, string>()

function hayOf(head: ClubHead): string {
  let hay = folded.get(head)
  if (hay === undefined) {
    hay = fold(`${head.name} ${head.id}`)
    folded.set(head, hay)
  }
  return hay
}

/** How many people name each club as their main club. */
export function mainClubCounts(people: readonly PersonHead[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const head of people) {
    if (head.mainClub === null || head.mainClub === '') continue
    counts.set(head.mainClub, (counts.get(head.mainClub) ?? 0) + 1)
  }
  return counts
}

/** The clubs matching the filters, in the chosen order. */
export function filterClubs(clubs: readonly ClubHead[], people: readonly PersonHead[], f: ClubFilterState): ClubHead[] {
  const words = fold(f.query.trim()).split(/\s+/).filter((w) => w !== '')
  const counts = mainClubCounts(people)
  const rows = clubs.filter((head) => {
    if (f.country !== '' && head.country !== f.country) return false
    if (f.area !== '' && head.area !== f.area) return false
    if (f.playable === 'in' && !head.playable) return false
    if (f.playable === 'out' && head.playable) return false
    if (words.length === 0) return true
    const hay = hayOf(head)
    return words.every((word) => hay.includes(word))
  })
  if (f.sort === 'name') return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (f.sort === 'players') {
    return rows.sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name))
  }
  return rows.sort((a, b) => {
    if (a.founded === null && b.founded === null) return a.name.localeCompare(b.name)
    if (a.founded === null) return 1
    if (b.founded === null) return -1
    return a.founded - b.founded || a.name.localeCompare(b.name)
  })
}

/** How many of the panel's filters are set and a one-line summary of them. */
export function clubsFilters(f: ClubFilterState, areaLabel: (id: string) => string): Filters {
  const parts: string[] = []
  if (f.country !== '') parts.push(countryName(f.country))
  if (f.area !== '') parts.push(areaLabel(f.area))
  if (f.playable === 'in') parts.push(t('club.playable'))
  if (f.playable === 'out') parts.push(t('club.kept-out'))
  return { count: parts.length, summary: parts.length ? parts.join(' · ') : t('filters.none') }
}

/** The count line of the list. */
export function clubsCount(shown: number, total: number): string {
  if (shown >= total) return t(`clubs.count.${total === 1 ? 'one' : 'other'}` as Key, { n: formatCount(total) })
  return t('clubs.count-some', { shown: formatCount(shown), total: formatCount(total) })
}

/** The line under a club's name: its country and founding year. */
export function clubSubtitle(head: Pick<ClubHead, 'country' | 'founded'>): string {
  const parts: string[] = []
  if (head.country !== '') parts.push(countryName(head.country))
  if (head.founded !== null) parts.push(String(head.founded))
  return parts.join(' · ')
}
