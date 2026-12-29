// The people list's pure helpers: the folded search, the filters, the sort and the one-line summary the folded panel shows.
import type { PersonHead } from '../core/types.ts'
import { countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'

export interface Filters { count: number; summary: string }

export type ProfileFilter = 'all' | 'player' | 'coach' | 'referee'
export type PeopleSort = 'name' | 'stature' | 'birth'

export interface PeopleFilterState {
  query: string
  profile: ProfileFilter
  role: string
  country: string
  club: string
  sort: PeopleSort
}

export const EMPTY_PEOPLE_FILTERS: PeopleFilterState = {
  query: '',
  profile: 'all',
  role: '',
  country: '',
  club: '',
  sort: 'name',
}

/** Case and accents folded, for the search. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const folded = new WeakMap<PersonHead, string>()

function hayOf(head: PersonHead): string {
  let hay = folded.get(head)
  if (hay === undefined) {
    hay = fold(`${head.name} ${head.id}`)
    folded.set(head, hay)
  }
  return hay
}

const profileOf = (head: PersonHead, profile: ProfileFilter): boolean => {
  if (profile === 'all') return true
  if (profile === 'player') return head.role !== null
  if (profile === 'coach') return head.coach
  return head.referee
}

/** The people matching the filters, in the chosen order. */
export function filterPeople(people: readonly PersonHead[], f: PeopleFilterState): PersonHead[] {
  const words = fold(f.query.trim()).split(/\s+/).filter((w) => w !== '')
  const rows = people.filter((head) => {
    if (!profileOf(head, f.profile)) return false
    if (f.role !== '' && head.role !== f.role) return false
    if (f.country !== '' && head.nationality !== f.country) return false
    if (f.club !== '' && head.mainClub !== f.club) return false
    if (words.length === 0) return true
    const hay = hayOf(head)
    return words.every((word) => hay.includes(word))
  })
  if (f.sort === 'name') return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (f.sort === 'stature') {
    return rows.sort((a, b) => {
      if (a.stature === null && b.stature === null) return a.name.localeCompare(b.name)
      if (a.stature === null) return 1
      if (b.stature === null) return -1
      return b.stature - a.stature || a.name.localeCompare(b.name)
    })
  }
  return rows.sort((a, b) => {
    if (a.born === null && b.born === null) return a.name.localeCompare(b.name)
    if (a.born === null) return 1
    if (b.born === null) return -1
    return a.born - b.born || a.name.localeCompare(b.name)
  })
}

/** How many of the panel's filters are set and a one-line summary of them. */
export function peopleFilters(f: PeopleFilterState, clubLabel: (id: string) => string): Filters {
  const parts: string[] = []
  if (f.profile !== 'all') parts.push(t(`people.profile.${f.profile}` as Key))
  if (f.role !== '') parts.push(t(`role.${f.role}` as Key))
  if (f.country !== '') parts.push(countryName(f.country))
  if (f.club !== '') parts.push(clubLabel(f.club))
  return { count: parts.length, summary: parts.length ? parts.join(' · ') : t('filters.none') }
}

/** The count line of the list. */
export function peopleCount(shown: number, total: number): string {
  if (shown >= total) return t(`people.count.${total === 1 ? 'one' : 'other'}` as Key, { n: formatCount(total) })
  return t('people.count-some', { shown: formatCount(shown), total: formatCount(total) })
}
